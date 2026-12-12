using System.Diagnostics;
using System.Management;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Core.SystemInfo;

/// <summary>
/// Collects real Windows hardware specs and live system telemetry using native Win32 APIs.
/// </summary>
public sealed class SystemMetricsCollector
{
    private ulong _prevIdle;
    private ulong _prevKernel;
    private ulong _prevUser;
    private bool _hasCpuSample;

    public DeviceInfo GetDeviceInfo(string agentVersion = "1.0.0")
    {
        var (osName, osVersion, osBuild) = ReadWindowsVersion();
        var cpuModel = ReadCpuModel();
        var (physicalCores, logicalProcessors) = ReadProcessorCounts();
        var (_, memTotal) = ReadMemory();

        return new DeviceInfo(
            Hostname: Environment.MachineName,
            OsName: osName,
            OsVersion: osVersion,
            OsBuild: osBuild,
            Architecture: RuntimeInformation.OSArchitecture.ToString().ToUpperInvariant(),
            CpuModel: cpuModel,
            CpuCores: physicalCores,
            CpuLogicalProcessors: logicalProcessors,
            MemoryTotalBytes: memTotal,
            Disks: ReadDisks(),
            AgentVersion: agentVersion
        );
    }

    public SystemMetrics CollectMetrics()
    {
        var cpu = SampleCpuPercent();
        var (memUsed, memTotal) = ReadMemory();
        var disks = ReadDisks();
        var net = ReadNetwork();
        var uptimeSec = Math.Max(0L, Environment.TickCount64 / 1000L);
        var extras = CollectExtras();

        return new SystemMetrics(
            CpuPercent: Math.Round(cpu, 1),
            MemoryUsedBytes: memUsed,
            MemoryTotalBytes: memTotal,
            Disks: disks,
            Network: net,
            UptimeSec: uptimeSec,
            CollectedAt: DateTimeOffset.UtcNow.ToString("O"),
            Extras: extras
        );
    }

    private TelemetryExtras CollectExtras()
    {
        var (batPct, isCharging, powerSrc) = ReadBattery();
        var tempC = ReadTemperatureC();
        var gpu = ReadGpuName();
        int? procCount = null;
        try { procCount = Process.GetProcesses().Length; } catch { }
        var localIp = ReadLocalIp();

        return new TelemetryExtras(
            TemperatureC: tempC,
            BatteryPercent: batPct,
            IsCharging: isCharging,
            PowerSource: powerSrc,
            GpuName: gpu,
            ProcessCount: procCount,
            LocalIp: localIp
        );
    }

    private static (int? Percent, bool? Charging, string Source) ReadBattery()
    {
        try
        {
            if (!GetSystemPowerStatus(out var sps)) return (null, null, "unknown");
            string src = sps.ACLineStatus switch
            {
                1 => "ac",
                0 => "battery",
                _ => "unknown",
            };
            bool noBattery = (sps.BatteryFlag & 128) != 0 || sps.BatteryLifePercent == 255;
            if (noBattery) return (null, null, src);
            bool charging = (sps.BatteryFlag & 8) != 0 || sps.ACLineStatus == 1;
            return (Math.Clamp((int)sps.BatteryLifePercent, 0, 100), charging, src);
        }
        catch
        {
            return (null, null, "unknown");
        }
    }

    private static double? ReadTemperatureC()
    {
        // Try non-admin performance counter thermal zone first (available on most Windows 10/11 laptops).
        try
        {
            using var searcher = new ManagementObjectSearcher(
                @"root\CIMV2",
                "SELECT Temperature FROM Win32_PerfFormattedData_Counters_ThermalZoneInformation");
            double maxC = double.NaN;
            foreach (var obj in searcher.Get())
            {
                if (obj["Temperature"] is not null && double.TryParse(obj["Temperature"].ToString(), out var k))
                {
                    // Kelvin -> Celsius (valid physical range 10..115 C)
                    var c = k > 200 ? k - 273.15 : k;
                    if (c is >= 10 and <= 115 && (double.IsNaN(maxC) || c > maxC))
                        maxC = c;
                }
            }
            if (!double.IsNaN(maxC)) return Math.Round(maxC, 1);
        }
        catch { }

        // Fallback to ACPI WMI thermal zone (when accessible).
        try
        {
            using var searcher = new ManagementObjectSearcher(
                @"root\WMI",
                "SELECT CurrentTemperature FROM MSAcpi_ThermalZoneTemperature");
            double maxC = double.NaN;
            foreach (var obj in searcher.Get())
            {
                if (obj["CurrentTemperature"] is not null && double.TryParse(obj["CurrentTemperature"].ToString(), out var tenthK))
                {
                    var c = (tenthK / 10.0) - 273.15;
                    if (c is >= 10 and <= 115 && (double.IsNaN(maxC) || c > maxC))
                        maxC = c;
                }
            }
            if (!double.IsNaN(maxC)) return Math.Round(maxC, 1);
        }
        catch { }

        return null;
    }

    private static string? _cachedGpu;
    private static string? ReadGpuName()
    {
        if (_cachedGpu is not null) return _cachedGpu;
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0000");
            var desc = key?.GetValue("DriverDesc")?.ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(desc))
            {
                _cachedGpu = desc;
                return desc;
            }
        }
        catch { }
        return null;
    }

    private static string? ReadLocalIp()
    {
        try
        {
            foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (nic.OperationalStatus != OperationalStatus.Up) continue;
                if (nic.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel) continue;
                foreach (var addr in nic.GetIPProperties().UnicastAddresses)
                {
                    if (addr.Address.AddressFamily == AddressFamily.InterNetwork)
                        return addr.Address.ToString();
                }
            }
        }
        catch { }
        return null;
    }

    private double SampleCpuPercent()
    {
        if (!GetSystemTimes(out var idleFt, out var kernelFt, out var userFt))
            return 0.0;

        var idle = ToUInt64(idleFt);
        var kernel = ToUInt64(kernelFt);
        var user = ToUInt64(userFt);

        if (!_hasCpuSample)
        {
            _prevIdle = idle;
            _prevKernel = kernel;
            _prevUser = user;
            _hasCpuSample = true;
            return 0.0;
        }

        var dIdle = idle - _prevIdle;
        var dKernel = kernel - _prevKernel;
        var dUser = user - _prevUser;

        _prevIdle = idle;
        _prevKernel = kernel;
        _prevUser = user;

        var total = dKernel + dUser;
        if (total == 0) return 0.0;
        var busy = total > dIdle ? total - dIdle : 0UL;
        return Math.Clamp((double)busy / total * 100.0, 0.0, 100.0);
    }

    private static (long Used, long Total) ReadMemory()
    {
        var status = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        if (!GlobalMemoryStatusEx(ref status))
            return (0, 0);

        var total = (long)status.ullTotalPhys;
        var avail = (long)status.ullAvailPhys;
        var used = Math.Max(0L, total - avail);
        return (used, total);
    }

    private static List<DiskMetric> ReadDisks()
    {
        var list = new List<DiskMetric>();
        foreach (var d in DriveInfo.GetDrives())
        {
            try
            {
                if (d.DriveType != DriveType.Fixed || !d.IsReady) continue;
                var name = d.Name.TrimEnd('\\');
                var label = string.IsNullOrWhiteSpace(d.VolumeLabel) ? null : d.VolumeLabel;
                list.Add(new DiskMetric(name, label, d.TotalSize, d.AvailableFreeSpace));
            }
            catch
            {
                // Skip unreadable/unmounted volumes.
            }
        }
        return list;
    }

    private static NetworkMetric ReadNetwork()
    {
        var online = NetworkInterface.GetIsNetworkAvailable();
        var list = new List<NetworkInterfaceMetric>();
        try
        {
            foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (nic.OperationalStatus != OperationalStatus.Up) continue;
                if (nic.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)
                    continue;
                long? speedMbps = nic.Speed > 0 ? nic.Speed / 1_000_000L : null;
                list.Add(new NetworkInterfaceMetric(nic.Name, nic.NetworkInterfaceType.ToString(), speedMbps));
            }
        }
        catch
        {
            // Ignore transient network adapter enumeration errors.
        }
        return new NetworkMetric(online && list.Count > 0, list);
    }

    private static (string OsName, string OsVersion, string? OsBuild) ReadWindowsVersion()
    {
        var v = Environment.OSVersion.Version;
        var osVersion = $"{v.Major}.{v.Minor}.{v.Build}";
        string? build = v.Build.ToString();
        string productName = "Windows";

        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            if (key is not null)
            {
                var rawProduct = key.GetValue("ProductName")?.ToString() ?? "Windows";
                var currentBuild = key.GetValue("CurrentBuild")?.ToString() ?? build;
                var displayVersion = key.GetValue("DisplayVersion")?.ToString();
                if (int.TryParse(currentBuild, out var buildNum) && buildNum >= 22000)
                {
                    rawProduct = rawProduct.Replace("Windows 10", "Windows 11", StringComparison.OrdinalIgnoreCase);
                }
                productName = string.IsNullOrWhiteSpace(displayVersion)
                    ? rawProduct
                    : $"{rawProduct} {displayVersion}";
                build = currentBuild;
            }
        }
        catch
        {
            // Fallback to Environment.OSVersion.
        }

        return (productName, osVersion, build);
    }

    private static string ReadCpuModel()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            var name = key?.GetValue("ProcessorNameString")?.ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(name)) return name;
        }
        catch
        {
            // Fallback.
        }
        return Environment.GetEnvironmentVariable("PROCESSOR_IDENTIFIER") ?? "Unknown CPU";
    }

    private static (int Physical, int Logical) ReadProcessorCounts()
    {
        var logical = Math.Max(1, Environment.ProcessorCount);
        try
        {
            uint len = 0;
            GetLogicalProcessorInformationEx(0 /* RelationProcessorCore */, IntPtr.Zero, ref len);
            if (len > 0)
            {
                var ptr = Marshal.AllocHGlobal((int)len);
                try
                {
                    if (GetLogicalProcessorInformationEx(0, ptr, ref len))
                    {
                        int cores = 0;
                        int offset = 0;
                        while (offset < len)
                        {
                            var size = Marshal.ReadInt32(ptr, offset + 4);
                            if (size <= 0) break;
                            cores++;
                            offset += size;
                        }
                        if (cores > 0) return (cores, logical);
                    }
                }
                finally
                {
                    Marshal.FreeHGlobal(ptr);
                }
            }
        }
        catch
        {
            // Fallback.
        }
        return (logical, logical);
    }

    private static ulong ToUInt64(FILETIME ft) => ((ulong)ft.dwHighDateTime << 32) | ft.dwLowDateTime;

    [StructLayout(LayoutKind.Sequential)]
    private struct FILETIME
    {
        public uint dwLowDateTime;
        public uint dwHighDateTime;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out FILETIME idleTime, out FILETIME kernelTime, out FILETIME userTime);

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    [StructLayout(LayoutKind.Sequential)]
    private struct SYSTEM_POWER_STATUS
    {
        public byte ACLineStatus;
        public byte BatteryFlag;
        public byte BatteryLifePercent;
        public byte SystemStatusFlag;
        public int BatteryLifeTime;
        public int BatteryFullLifeTime;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS lpSystemPowerStatus);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetLogicalProcessorInformationEx(
        int relationshipType,
        IntPtr buffer,
        ref uint returnedLength);
}
