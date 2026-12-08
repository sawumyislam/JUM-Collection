function doGet() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName("Products");

  if (!sheet || sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    return jsonResponse({ rows: [] });
  }

  var values = sheet
    .getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn())
    .getDisplayValues();
  var headers = values.shift().map(function (header) {
    return String(header).trim();
  });
  var rows = values.map(function (valuesRow) {
    var row = {};
    headers.forEach(function (header, index) {
      row[header] = valuesRow[index] || "";
    });
    return row;
  });

  return jsonResponse({ rows: rows });
}

function jsonResponse(payload, statusCode) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
