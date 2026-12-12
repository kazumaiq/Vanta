// Reproducible Windows Agent & MSI installer release script.
// Usage: node scripts/windows-release.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = pkg.version || "1.0.0";

const distDir = join(root, "dist", "windows");
const desktopPublishDir = join(distDir, "publish-desktop");
const cliPublishDir = join(distDir, "publish-cli");
mkdirSync(desktopPublishDir, { recursive: true });
mkdirSync(cliPublishDir, { recursive: true });

const dotnetExe = existsSync(join(process.env.USERPROFILE || "", ".dotnet10", "dotnet.exe"))
  ? join(process.env.USERPROFILE || "", ".dotnet10", "dotnet.exe")
  : "dotnet";

function run(cmd, args, cwd = root) {
  console.log(">", cmd, args.join(" "));
  execFileSync(cmd, args, {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      DOTNET_ROOT: existsSync(join(process.env.USERPROFILE || "", ".dotnet10"))
        ? join(process.env.USERPROFILE || "", ".dotnet10")
        : process.env.DOTNET_ROOT,
    },
  });
}

// 1. Publish self-contained single-file WPF desktop executable (VANTA.exe)
run(dotnetExe, [
  "publish",
  "apps/windows-agent/src/Vanta.Agent.Desktop/Vanta.Agent.Desktop.csproj",
  "-c",
  "Release",
  "-r",
  "win-x64",
  "--self-contained",
  "true",
  "-p:PublishSingleFile=true",
  "-p:IncludeNativeLibrariesForSelfExtract=true",
  "-p:EnableCompressionInSingleFile=true",
  "-p:PublishReadyToRun=true",
  `-p:Version=${version}`,
  `-p:FileVersion=${version}.0`,
  `-p:AssemblyVersion=${version}.0`,
  "-o",
  desktopPublishDir,
]);

// 2. Publish self-contained CLI (vanta-agent.exe)
run(dotnetExe, [
  "publish",
  "apps/windows-agent/src/Vanta.Agent.Cli/Vanta.Agent.Cli.csproj",
  "-c",
  "Release",
  "-r",
  "win-x64",
  "--self-contained",
  "true",
  "-p:PublishSingleFile=true",
  "-p:EnableCompressionInSingleFile=true",
  `-p:Version=${version}`,
  "-o",
  cliPublishDir,
]);

const vantaExe = join(distDir, "VANTA.exe");
const cliExe = join(distDir, "vanta-agent.exe");
copyFileSync(join(desktopPublishDir, "VANTA.exe"), vantaExe);
copyFileSync(join(cliPublishDir, "vanta-agent.exe"), cliExe);

// 3. Optional Authenticode signing of VANTA.exe before MSI packaging
const certPath = process.env.VANTA_SIGN_CERT_PATH;
const certPassword = process.env.VANTA_SIGN_CERT_PASSWORD;
const timestampUrl = process.env.VANTA_SIGN_TIMESTAMP_URL || "http://timestamp.digicert.com";
const isSigned = Boolean(certPath && existsSync(certPath));

function maybeSign(file) {
  if (!isSigned) return;
  const args = ["sign", "/fd", "SHA256", "/f", certPath, "/tr", timestampUrl, "/td", "SHA256"];
  if (certPassword) args.push("/p", certPassword);
  args.push(file);
  run("signtool.exe", args);
}

maybeSign(join(desktopPublishDir, "VANTA.exe"));
maybeSign(vantaExe);
maybeSign(cliExe);

// 4. Build WiX v5 MSI installer
run(dotnetExe, [
  "build",
  "apps/windows-installer/Vanta.Installer.wixproj",
  "-c",
  "Release",
  `-p:ProductVersion=${version}`,
  `-p:PublishDir=${desktopPublishDir}`,
]);

const msiCandidates = [
  join(root, "apps", "windows-installer", "bin", "Release", `VANTA-Setup-${version}-x64.msi`),
  join(
    root,
    "apps",
    "windows-installer",
    "bin",
    "x64",
    "Release",
    `VANTA-Setup-${version}-x64.msi`,
  ),
];
const builtMsi = msiCandidates.find((p) => existsSync(p));
if (!builtMsi) throw new Error(`Built MSI not found in: ${msiCandidates.join(", ")}`);
const finalMsi = join(distDir, `VANTA-Setup-${version}-x64.msi`);
copyFileSync(builtMsi, finalMsi);
maybeSign(finalMsi);

// 5. Write SHA256SUMS.txt
const artifacts = [vantaExe, cliExe, finalMsi];
const sums = artifacts.map((file) => {
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
  const name = file.split(/[\\/]/).pop();
  const sizeMb = (statSync(file).size / (1024 * 1024)).toFixed(2);
  console.log(`Artifact: ${name} (${sizeMb} MiB) sha256=${hash.slice(0, 16)}...`);
  return `${hash}  ${name}`;
});
writeFileSync(join(distDir, "SHA256SUMS.txt"), sums.join("\n") + "\n", "utf8");

if (!isSigned) {
  console.log(
    "\nNOTE: Release artifacts are UNSIGNED (VANTA_SIGN_CERT_PATH not configured). Set VANTA_SIGN_CERT_PATH and VANTA_SIGN_CERT_PASSWORD to enable Authenticode signing.",
  );
}
