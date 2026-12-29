import { memo } from "react";
import QRCode from "react-qr-code";
import { ROUTES } from "../../../lib/navigation/routes.js";

export function getDelegateInvitationUrl(token) {
  const path = ROUTES.DELEGATE_INVITATION_PATTERN.replace(
    ":token",
    encodeURIComponent(token)
  );
  return new URL(path, window.location.origin).href;
}

export const DelegateInvitationQr = memo(function DelegateInvitationQr({
  url,
  teamName,
  svgRef,
}) {
  return (
    <div style={{ display: "grid", placeItems: "center", aspectRatio: "1", background: "#fff" }}>
      <QRCode
        ref={svgRef}
        value={url}
        title={`QR de invitación de ${teamName}`}
        role="img"
        level="M"
        shapeRendering="crispEdges"
        style={{ display: "block", width: "72%", height: "auto" }}
      />
    </div>
  );
});
