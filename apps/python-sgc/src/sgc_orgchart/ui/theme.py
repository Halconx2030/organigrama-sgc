"""Estilos CSS locales 100% offline para la hoja A4 Horizontal e impresión."""

A4_CSS = """
.a4-sheet {
  width: 297mm;
  height: 210mm;
  background: #ffffff;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
  padding: 7mm 9mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
  box-sizing: border-box;
  transform-origin: top center;
  transition: transform 0.2s ease;
  color: #0f172a;
}
.page-indicator {
  font-size: 8pt;
  color: #334155;
  text-align: right;
  margin-bottom: 2px;
}
.sgc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 7.5pt;
  color: #0f172a;
}
.sgc-table td, .sgc-table th {
  border: 1px solid #334155;
  padding: 3px 6px;
  vertical-align: middle;
}
.version-table {
  width: 68%;
  border-collapse: collapse;
  font-size: 6.8pt;
  color: #0f172a;
}
.version-table th, .version-table td {
  border: 1px solid #475569;
  padding: 2px 5px;
  text-align: left;
}
.version-table th {
  background-color: #e2e8f0;
  font-weight: 700;
}
.node-group { cursor: pointer; transition: opacity 0.15s ease; outline: none; }
.node-group:hover .node-rect { filter: brightness(0.96); }
.selection-ring { pointer-events: none; }
@media print {
  @page { size: A4 landscape; margin: 0; }
  .no-print { display: none !important; }
  .a4-sheet {
    box-shadow: none !important;
    margin: 0 !important;
    transform: scale(1) !important;
    break-after: page;
    page-break-after: always;
  }
  .page-indicator { display: none !important; }
  .selection-ring { display: none !important; }
}
"""
