// The OCR table screen saves its table as an HTML string (ocr_prediction_json.text) and exports it as an .html
// file. Cell text is typed by annotators, so it is escaped on the way out and read back as text on the way in:
// a typed <b> or a & survives the round trip as typed, and never becomes markup in the saved string or the
// exported file.

export const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Text of a parsed cell: <br> becomes a line break, tags are dropped, entities are decoded.
const readCellText = (cell) => {
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return (copy.textContent || '').trim();
};

export const parseHtmlTableToData = (htmlString) => {
  try {
    console.log('Parsing HTML table:', htmlString);
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');
    const table = doc.querySelector('table');
    
    if (!table) {
      console.warn('No table found in HTML');
      return { rows: [], columns: [], mergedCells: {} };
    }

    const headers = [];
    const headerRow = table.querySelector('thead tr');
    
    if (headerRow) {
      const headerCells = headerRow.querySelectorAll('th');
      headerCells.forEach((cell, index) => {
        const headerText = cell.textContent?.trim() || `Column ${index + 1}`;
        headers.push({
          accessor: `col${index + 1}`,
          Header: headerText,
          type: 'text',
          width: 150,
          editable: true,
        });
      });
    }

    if (headers.length === 0) {
      const firstRow = table.querySelector('tbody tr');
      if (firstRow) {
        const cells = firstRow.querySelectorAll('td');
        cells.forEach((_, index) => {
          headers.push({
            accessor: `col${index + 1}`,
            Header: `Column ${index + 1}`,
            type: 'text',
            width: 150,
            editable: true,
          });
        });
      }
    }

    const rows = [];
    const mergedCells = {};
    const tbody = table.querySelector('tbody');
    
    if (tbody) {
      const dataRows = tbody.querySelectorAll('tr');
      
      dataRows.forEach((row, rowIndex) => {
        const cells = row.querySelectorAll('td, th');
        let colIndex = 0;
        
        cells.forEach((cell) => {
          const colSpan = parseInt(cell.getAttribute('colSpan') || '1');
          const rowSpan = parseInt(cell.getAttribute('rowSpan') || '1');
          
          if (colSpan > 1 || rowSpan > 1) {
            const cellKey = `${rowIndex}-${colIndex}`;
            mergedCells[cellKey] = {
              isFirst: true,
              colSpan: colSpan,
              rowSpan: rowSpan,
              startRow: rowIndex,
              startCol: colIndex,
              endRow: rowIndex + rowSpan - 1,
              endCol: colIndex + colSpan - 1
            };
            
            for (let i = rowIndex; i < rowIndex + rowSpan; i++) {
              for (let j = colIndex; j < colIndex + colSpan; j++) {
                if (i === rowIndex && j === colIndex) continue;
                const hiddenKey = `${i}-${j}`;
                mergedCells[hiddenKey] = {
                  isFirst: false,
                  hidden: true
                };
              }
            }
          }
          
          colIndex += colSpan;
        });
      });
      
      dataRows.forEach((row, rowIndex) => {
        const cells = row.querySelectorAll('td, th');
        const rowData = { id: rowIndex + 1 };
        
        let colIndex = 0;
        cells.forEach((cell) => {
          const colSpan = parseInt(cell.getAttribute('colSpan') || '1');
          
          if (colIndex < headers.length) {
            rowData[headers[colIndex].accessor] = readCellText(cell);
          }
          
          colIndex += colSpan;
        });
        
        rows.push(rowData);
      });
    }

    console.log('Parsed rows:', rows);
    console.log('Parsed columns:', headers);
    console.log('Detected merged cells:', mergedCells);
    
    return { rows, columns: headers, mergedCells };
    
  } catch (error) {
    console.error('Error parsing HTML table:', error);
    return { rows: [], columns: [], mergedCells: {} };
  }
};


export const convertDataToHtmlTable = (data, cols, mc = {}) => {
  let html = '<table>\n';
  
  if (cols && cols.length > 0) {
    html += '  <thead>\n     <tr>\n';
    cols.forEach(col => {
      html += `      <th>${escapeHtml(col.Header || col.accessor)}</th>\n`;
    });
    html += '     </tr>\n  </thead>\n';
  }
  
  if (data && data.length > 0) {
    html += '  <tbody>\n';
    data.forEach((row, rowIndex) => {
      html += '      <tr>\n';
      
      let colIndex = 0;
      while (colIndex < cols.length) {
        const cellKey = `${rowIndex}-${colIndex}`;
        const mergedCell = mc[cellKey];
        
        if (mergedCell && mergedCell.hidden) {
          colIndex++;
          continue;
        }
        
        const colSpan = mergedCell && mergedCell.colSpan ? mergedCell.colSpan : 1;
        const rowSpan = mergedCell && mergedCell.rowSpan ? mergedCell.rowSpan : 1;
        
        let cellValue = row[cols[colIndex]?.accessor] || '';
        if (mergedCell && mergedCell.isFirst) {
          cellValue = data[mergedCell.startRow]?.[cols[mergedCell.startCol]?.accessor] || '';
        }
        
        if (colSpan > 1 || rowSpan > 1) {
          html += `        <td colSpan="${colSpan}" rowSpan="${rowSpan}">${escapeHtml(cellValue)}</td>\n`;
        } else {
          html += `        <td>${escapeHtml(cellValue)}</td>\n`;
        }
        
        colIndex += colSpan;
      }
      
      html += '      </tr>\n';
    });
    html += '  </tbody>\n';
  }
  
  html += '</table>';
  
  return html;
};
