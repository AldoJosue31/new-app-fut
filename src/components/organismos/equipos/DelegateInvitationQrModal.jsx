import { useRef, useState } from "react";
import styled from "styled-components";
import { RiDownloadLine, RiFileCopyLine } from "react-icons/ri";
import { Modal } from "../Modal";
import { ExportDownloadButton } from "../tabs/torneos/exports/shared/ExportPreviewHeader";
import { DelegateInvitationQr, getDelegateInvitationUrl } from "./DelegateInvitationQr";
import { notify } from "../../../lib/notifications/notify.js";

async function downloadQrPng(svg, teamName) {
  const modules = svg.viewBox.baseVal.width;
  const pixelsPerModule = Math.ceil(1024 / (modules + 8));
  const quietZone = 4 * pixelsPerModule;
  const qrSize = modules * pixelsPerModule;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = qrSize + 2 * quietZone;

  const qr = svg.cloneNode(true);
  qr.removeAttribute("style");
  qr.setAttribute("width", qrSize);
  qr.setAttribute("height", qrSize);
  const markup = new XMLSerializer().serializeToString(qr);
  const svgUrl = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));

  try {
    const image = new Image();
    image.src = svgUrl;
    await image.decode();

    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, quietZone, quietZone);

    const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("No se pudo crear la imagen.");

    const pngUrl = URL.createObjectURL(png);
    const download = document.createElement("a");
    const fileName = teamName.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
    download.href = pngUrl;
    download.download = `invitacion-${fileName.slice(0, 100) || "equipo"}.png`;
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(pngUrl), 10_000);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function DelegateInvitationQrModal({ invitation, onClose, onCopy }) {
  const dialogRef = useRef(null);
  const svgRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const active = invitation?.status === "active" && Boolean(invitation.token);
  const url = active ? getDelegateInvitationUrl(invitation.token) : "";

  const handleDownload = async () => {
    if (!svgRef.current || exporting) return;

    setExporting(true);
    try {
      await downloadQrPng(svgRef.current, invitation.teamName);
    } catch {
      notify.error("No se pudo descargar la imagen del QR.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="QR de invitación"
      dialogRef={dialogRef}
      width="440px"
    >
      <QrContent>
        {active ? (
          <>
            <div className="qr-preview">
              <DelegateInvitationQr url={url} teamName={invitation.teamName} svgRef={svgRef} />
            </div>
            <strong>{invitation.teamName}</strong>
            <label>
              Enlace de invitación
              <input readOnly value={url} onFocus={(event) => event.target.select()} />
            </label>
            <div className="qr-actions">
              <button type="button" onClick={() => onCopy(invitation)}>
                <RiFileCopyLine aria-hidden="true" /> Copiar enlace
              </button>
              <ExportDownloadButton
                onExport={handleDownload}
                isExporting={exporting}
                exportLabel="Descargar PNG"
                icon={<RiDownloadLine aria-hidden="true" />}
              />
            </div>
          </>
        ) : (
          <p role="status">Esta invitación ya no está disponible para compartir.</p>
        )}
      </QrContent>
    </Modal>
  );
}

const QrContent = styled.div`
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
  overflow-wrap: anywhere;

  .qr-preview {
    width: min(100%, 250px);
    overflow: hidden;
    border-radius: 10px;
  }

  label {
    display: grid;
    gap: 6px;
    min-width: 0;
    width: 100%;
    text-align: left;
    font-size: 0.82rem;
    font-weight: 650;
  }

  input {
    width: 100%;
    padding: 9px 11px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 8px;
    background: ${({ theme }) => theme.bgtotal};
    color: inherit;
    font: inherit;
  }

  .qr-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .qr-actions > button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 6px 10px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 8px;
    background: ${({ theme }) => theme.bgcards};
    color: inherit;
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
`;
