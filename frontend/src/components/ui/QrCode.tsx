import qrcode from "qrcode-generator";
import { useMemo } from "react";

type QrCodeProps = {
  value: string;
  /** Description pour les lecteurs d'écran. */
  label: string;
  className?: string;
};

/** QR code en SVG (modules noirs sur fond blanc, marge de 4 modules exigée par la norme). */
export function QrCode({ value, label, className = "" }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) {
          d += `M${col + 4} ${row + 4}h1v1h-1z`;
        }
      }
    }
    return { size: count + 8, path: d };
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={`block bg-white ${className}`}
    >
      <path d={path} fill="#000" />
    </svg>
  );
}
