import { useRef, useState } from "react";
import styled from "styled-components";
import { RiPrinterLine } from "react-icons/ri";
import { Modal } from "../Modal";
import { MatchSheetPreview } from "../tabs/torneos/exports/match-sheets/MatchSheetPreview";
import { ExportDownloadButton } from "../tabs/torneos/exports/shared/ExportPreviewHeader";
import { DelegateInvitationQr, getDelegateInvitationUrl } from "./DelegateInvitationQr";
import { notify } from "../../../lib/notifications/notify.js";

const paperSizes = {
  letter: { label: "Carta", width: 215.9, height: 279.4 },
  a4: { label: "A4", width: 210, height: 297 },
};
const layouts = {
  large: { columns: 2, rows: 3, qrSize: 48, fontSize: 12 },
  compact: { columns: 3, rows: 4, qrSize: 36, fontSize: 10 },
};
const pixelsPerMillimeter = 96 / 25.4;

// The preview and the isolated print document use the same sheet geometry.
const sheetStyles = `
  .delegate-qr-sheet {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    gap: 2mm;
    width: var(--paper-width);
    height: calc(var(--paper-height) - 1mm);
    padding: 10mm;
    background: #fff;
    color: #161616;
    font: 700 var(--team-font-size)/1.2 Arial, sans-serif;
  }
  .delegate-qr-sheet .qr-cutout {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: 2mm;
    border: 0.25mm dashed #777;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .delegate-qr-sheet .qr-symbol {
    width: var(--qr-size);
    max-width: 100%;
    flex: 0 0 auto;
  }
`;

function printSheets(sheets, paper) {
  const printWindow = window.open("", "_blank", "width=900,height=900");
  if (!printWindow) {
    notify.error("Permite las ventanas emergentes para imprimir los códigos QR.");
    return;
  }

  printWindow.opener = null;
  const printDocument = printWindow.document;
  printDocument.title = "Códigos QR de invitaciones";
  printDocument.documentElement.lang = "es";
  const styles = printDocument.createElement("style");
  styles.textContent = `
    ${sheetStyles}
    @page { size: ${paper.width}mm ${paper.height}mm; margin: 0; }
    html, body { margin: 0; }
    @media screen {
      body { display: grid; justify-items: center; gap: 16px; padding: 16px; background: #e6e6e6; }
      button { cursor: pointer; padding: 8px 16px; font: 600 14px Arial, sans-serif; }
    }
    @media print {
      button { display: none; }
      .delegate-qr-sheet + .delegate-qr-sheet { break-before: page; }
      .delegate-qr-sheet { break-inside: avoid; }
    }
  `;
  printDocument.head.append(styles);

  const button = printDocument.createElement("button");
  button.type = "button";
  button.textContent = "Imprimir todo";
  button.addEventListener("click", () => printWindow.print());
  printDocument.body.append(button);
  for (const sheet of sheets) {
    printDocument.body.append(printDocument.importNode(sheet, true));
  }
  printWindow.requestAnimationFrame(() => {
    printWindow.focus();
    printWindow.print();
  });
}

export function DelegateInvitationQrExportModal({ invitations, onClose }) {
  const [paperSize, setPaperSize] = useState("letter");
  const [density, setDensity] = useState("large");
  const dialogRef = useRef(null);
  const previewsRef = useRef(null);
  const paper = paperSizes[paperSize];
  const { columns, rows, qrSize, fontSize } = layouts[density];
  const perSheet = columns * rows;
  const pages = Array.from(
    { length: Math.ceil(invitations.length / perSheet) },
    (_, index) => invitations.slice(index * perSheet, (index + 1) * perSheet)
  );
  const sheetVariables = {
    "--paper-width": `${paper.width}mm`,
    "--paper-height": `${paper.height}mm`,
    "--columns": columns,
    "--rows": rows,
    "--qr-size": `${qrSize}mm`,
    "--team-font-size": `${fontSize}pt`,
  };

  const handlePrint = () => {
    if (invitations.some(({ expires_at }) => new Date(expires_at).getTime() <= Date.now())) {
      notify.error("Una invitación acaba de caducar. Revisa la vista previa antes de imprimir.");
      return;
    }

    const sheets = previewsRef.current?.querySelectorAll(".delegate-qr-sheet");
    if (sheets?.length) printSheets(sheets, paper);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      dialogRef={dialogRef}
      title="Exportar QR de invitaciones"
      width="900px"
      bodyPadding="0"
    >
      <style>{sheetStyles}</style>
      <ExportControls>
        <label>
          Papel
          <select value={paperSize} onChange={(event) => setPaperSize(event.target.value)}>
            {Object.entries(paperSizes).map(([value, size]) => (
              <option key={value} value={value}>{size.label}</option>
            ))}
          </select>
        </label>
        <label>
          Tamaño de tarjeta
          <select value={density} onChange={(event) => setDensity(event.target.value)}>
            <option value="large">Grande · 6 por hoja</option>
            <option value="compact">Compacta · 12 por hoja</option>
          </select>
        </label>
        <ExportDownloadButton
          onExport={handlePrint}
          disabled={pages.length === 0}
          exportLabel="Imprimir todo"
          icon={<RiPrinterLine aria-hidden="true" />}
        />
      </ExportControls>
      <ExportPreview ref={previewsRef}>
        <p role="status">
          {pages.length > 0
            ? `${invitations.length} ${invitations.length === 1 ? "código" : "códigos"} QR · ${pages.length} ${pages.length === 1 ? "hoja" : "hojas"}`
            : "Ya no hay invitaciones activas en esta selección."}
        </p>
        {pages.map((page, index) => (
          <section key={index} aria-label={`Hoja ${index + 1} de ${pages.length}`}>
            <MatchSheetPreview
              width={paper.width * pixelsPerMillimeter}
              height={(paper.height - 1) * pixelsPerMillimeter}
              maxScale={0.68}
            >
              <div className="delegate-qr-sheet" style={sheetVariables}>
                {page.map((invitation) => (
                  <div className="qr-cutout" key={invitation.id}>
                    <div className="qr-symbol">
                      <DelegateInvitationQr
                        url={getDelegateInvitationUrl(invitation.token)}
                        teamName={invitation.teamName}
                      />
                    </div>
                    <strong>{invitation.teamName}</strong>
                  </div>
                ))}
              </div>
            </MatchSheetPreview>
          </section>
        ))}
      </ExportPreview>
    </Modal>
  );
}

const ExportControls = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 10px 16px;
  padding: 14px 18px;
  border-bottom: 1px solid ${({ theme }) => theme.bg4};

  label {
    display: grid;
    gap: 5px;
    font-size: 0.8rem;
    font-weight: 700;
  }

  select {
    min-height: 40px;
    padding: 7px 9px;
    border: 1px solid ${({ theme }) => theme.bg4};
    border-radius: 8px;
    background: ${({ theme }) => theme.bgcards};
    color: inherit;
    font: inherit;
  }

  .export-action {
    margin-inline-start: auto;
  }
`;

const ExportPreview = styled.div`
  display: grid;
  gap: 16px;
  min-width: 0;
  padding: 14px 18px 22px;
  background: ${({ theme }) => theme.bgtotal};

  p {
    margin: 0;
    text-align: center;
    font-size: 0.83rem;
  }

  section {
    min-width: 0;
  }
`;
