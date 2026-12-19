var SHEET_HEADERS = [
  "SKU",
  "Category",
  "Product Type",
  "Item Group",
  "Title",
  "Price",
  "Stock",
  "Quantity",
  "Color",
  "Fabric",
  "Care-Iron",
  "Care-Wash",
  "Description",
  "ImageUrl",
  "GalleryUrls",
  "Featured",
  "Badge",
  "Sizes",
  "WhatsappText"
];

function getTargetSheet() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return spreadsheet.getSheetByName("Products") || spreadsheet.getSheets()[0];
}

function normalizeHeader(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

function doGet() {
  var sheet = getTargetSheet();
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

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = String(payload.action || "").toLowerCase();
    var product = payload.product || {};
    var sheet = getTargetSheet();

    if (!sheet) {
      return jsonResponse({ error: "No sheet found." });
    }

    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, SHEET_HEADERS.length).setValues([SHEET_HEADERS]);
    }

    var lastCol = Math.max(sheet.getLastColumn(), SHEET_HEADERS.length);
    var headers = sheet
      .getRange(1, 1, 1, lastCol)
      .getDisplayValues()[0]
      .map(function (h) {
        return String(h || "").trim();
      });

    var colIndexMap = {};
    headers.forEach(function (h, idx) {
      if (h) colIndexMap[normalizeHeader(h)] = idx;
    });

    var targetKey = String(product.sku || product.id || "").trim();
    if (!targetKey) {
      return jsonResponse({ error: "Product SKU or ID is required." });
    }

    var rowIndex = findRowIndexById(sheet, colIndexMap, targetKey);

    if (action === "delete") {
      if (rowIndex === -1) {
        return jsonResponse({ message: "Row already absent in Google Sheet." });
      }
      sheet.deleteRow(rowIndex);
      return jsonResponse({ message: "Deleted product " + targetKey + " from Google Sheet." });
    }

    var mappedValues = mapProductToRowValues(headers, product);

    if (action === "create") {
      if (rowIndex !== -1) {
        sheet.getRange(rowIndex, 1, 1, headers.length).setValues([mappedValues]);
        return jsonResponse({ message: "Updated existing row " + targetKey + " in Google Sheet." });
      }
      sheet.appendRow(mappedValues);
      return jsonResponse({ message: "Added product " + targetKey + " to Google Sheet." });
    }

    if (action === "update") {
      if (rowIndex === -1) {
        sheet.appendRow(mappedValues);
        return jsonResponse({ message: "Appended missing row " + targetKey + " to Google Sheet." });
      }
      sheet.getRange(rowIndex, 1, 1, headers.length).setValues([mappedValues]);
      return jsonResponse({ message: "Updated product " + targetKey + " in Google Sheet." });
    }

    return jsonResponse({ error: "Unsupported action: " + action });
  } catch (err) {
    return jsonResponse({ error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function findRowIndexById(sheet, colIndexMap, targetKey) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  var skuIdx = colIndexMap.sku !== undefined ? colIndexMap.sku : colIndexMap.id;
  if (skuIdx === undefined) return -1;

  var ids = sheet.getRange(2, skuIdx + 1, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || "").trim() === targetKey) {
      return i + 2;
    }
  }
  return -1;
}

function mapProductToRowValues(headers, product) {
  var valueMap = {
    id: product.id || product.sku || "",
    sku: product.sku || product.id || "",
    category: product.categoryLabel || product.category || "",
    producttype: product.productType || "",
    itemgroup: product.itemGroup || "",
    title: product.title || "",
    price: product.price || "",
    stock: product.inStock === false ? "Out of Stock" : "In Stock",
    quantity: product.quantity !== null && product.quantity !== undefined ? String(product.quantity) : "",
    color: product.color || "",
    fabric: product.fabric || "",
    careiron: (product.care && product.care.iron) || "",
    carewash: (product.care && product.care.wash) || "",
    description: product.description || "",
    imageurl: product.imageUrl || "",
    galleryurls: Array.isArray(product.images)
      ? product.images.filter(function (u) { return u !== product.imageUrl; }).join(", ")
      : "",
    featured: product.featured ? "TRUE" : "FALSE",
    badge: product.badge || "",
    sizes: Array.isArray(product.sizes) ? product.sizes.join(", ") : "",
    whatsapptext: product.whatsappText || ""
  };

  return headers.map(function (header) {
    var key = normalizeHeader(header);
    return valueMap[key] !== undefined ? valueMap[key] : "";
  });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}
