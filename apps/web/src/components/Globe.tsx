import { useEffect, useRef } from "react";
import { Monitor, Smartphone, Laptop } from "lucide-react";
import land from "./land.json";

// Natural Earth 1:110m land, public domain. Longitude intervals for each latitude.
const rad = Math.PI / 180;
export function Globe() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (typeof matchMedia !== "function" || typeof IntersectionObserver === "undefined") return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const points: number[][] = [];
    land.forEach((row, i) => {
      const lat = (i - 89) * rad,
        r = Math.cos(lat);
      for (let lon = -180; lon < 180; lon += 1 / r) {
        if (row.filter((x) => x < lon).length % 2)
          points.push([r * Math.sin(lon * rad), Math.sin(lat), r * Math.cos(lon * rad)]);
      }
    });
    let angle = 0.52,
      drag = false,
      last = 0,
      frame = 0,
      visible = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    ctx.setTransform(2, 0, 0, 2, 600, 600);
    const draw = () => {
      ctx.clearRect(-300, -300, 600, 600);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      ctx.fillStyle = "#d1bcff";
      for (const p of points) {
        const x = p[0]! * c - p[2]! * s,
          z = p[2]! * c + p[0]! * s,
          y = p[1]!;
        const depth = z * 0.866 + y * 0.5;
        if (depth < 0) continue;
        ctx.globalAlpha = 0.39 + 0.52 * depth;
        ctx.fillRect(x * 211 - 1, (z * 0.5 - y * 0.866) * 211 - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
    };
    function tick(now: number) {
      if (!drag && now - last > 42) {
        angle += 0.0016;
        draw();
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    function start() {
      cancelAnimationFrame(frame);
      if (visible && !reduced.matches) frame = requestAnimationFrame(tick);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      start();
    });
    observer.observe(canvas);
    reduced.addEventListener("change", start);
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      drag = true;
    };
    canvas.onlostpointercapture = () => {
      drag = false;
    };
    canvas.onpointermove = (e) => {
      if (drag) {
        angle -= (e.movementX * 3) / canvas.clientWidth;
        draw();
      }
    };
    draw();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      reduced.removeEventListener("change", start);
    };
  }, []);
  return (
    <div className="planet" aria-hidden="true">
      <div className="sphere" />
      <canvas ref={ref} width="1200" height="1200" />
      <svg viewBox="0 0 600 600" fill="none">
        <defs>
          <filter id="halo">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>
        {[0, 1].map((i) => (
          <g key={i} transform={i ? "rotate(39 300 300)" : "rotate(-23 300 300)"}>
            <ellipse cx="300" cy="300" rx="289" ry="102" stroke="#bd94ff" opacity=".22" />
            <path d="M11 300 A289 102 0 0 0 589 300" stroke="#ceafff" opacity=".86" />
            <path
              d="M11 300 A289 102 0 0 0 589 300"
              stroke="#8c50ff"
              strokeWidth="5"
              filter="url(#halo)"
            />
          </g>
        ))}
        {[
          [157, 440],
          [422, 355],
          [296, 197],
          [488, 285],
          [195, 262],
        ].map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r="10" fill="#9452ff" filter="url(#halo)" />
            <circle cx={x} cy={y} r="4" fill="white" />
          </g>
        ))}
      </svg>
      <span style={{ top: "17%", left: "14%" }}>
        <Monitor />
      </span>
      <span style={{ top: "29%", right: "4%" }}>
        <Smartphone />
      </span>
      <span style={{ bottom: "12%", right: "14%" }}>
        <Laptop />
      </span>
    </div>
  );
}
