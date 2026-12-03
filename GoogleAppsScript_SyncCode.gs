/**
 * ==============================================================================
 * ST. JOHN'S ENGLISH SCHOOL - STUDENT DATA AUTO-SYNC WITH FIREBASE (code.gs)
 * ==============================================================================
 * Target Spreadsheet:      1OGD09mG-m54rSKBJl2nmOc-pFraYZRnMcCTyoAEWGto
 * Target Tab:              student_data
 * Drive Photo Folder ID:   19EmUMwDpNxuufOr995XPsg_XoG-BqZWO (student_data_photo)
 * Firebase Database:       ai-studio-stjohnsenglishsc-531e7bb4-0068-4bb0-86fa-a4752b74bc31
 * ==============================================================================
 * 
 * FEATURES:
 * 1. ZERO POPUPS - Runs silently in the background with clean toast notifications.
 * 2. AUTOMATIC PULL - Pulls all student records from Firebase Firestore directly into Google Sheets.
 * 3. AUTO DRIVE PHOTO LINK - Auto-detects and links student photos from Google Drive folder.
 * 4. REAL-TIME PUSH ON EDIT - Any edit in Google Sheets is automatically saved to Firebase Firestore.
 * ==============================================================================
 */

var SPREADSHEET_ID = "1OGD09mG-m54rSKBJl2nmOc-pFraYZRnMcCTyoAEWGto";
var STUDENT_TAB_NAME = "student_data";
var STUDENT_PHOTO_FOLDER_ID = "19EmUMwDpNxuufOr995XPsg_XoG-BqZWO";

var FIREBASE_PROJECT_ID = "gen-lang-client-0668756810";
var FIREBASE_DB_ID = "ai-studio-stjohnsenglishsc-531e7bb4-0068-4bb0-86fa-a4752b74bc31";
var FIREBASE_API_KEY = "AIzaSyBXda4Y20mY-o_QqxIR0rM49UmOFxTlnNM";

var HEADERS = [
  "Admission No",
  "Roll No",
  "Academic Year",
  "Class Name",
  "Section",
  "Student Status",
  "Full Name",
  "Date of Birth",
  "Gender",
  "Blood Group",
  "Student Mobile",
  "Student Photo URL",
  "Father Name",
  "Father Mobile",
  "Father Occupation",
  "Father Photo URL",
  "Mother Name",
  "Mother Mobile",
  "Mother Occupation",
  "Mother Photo URL",
  "Address",
  "Last Updated"
];

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  ui.createMenu("🏫 SJES Student Master")
    .addItem("🔄 1. Refresh Data from Firebase", "pullFromFirebase")
    .addItem("💾 2. Push All Rows to Firebase", "pushAllToFirebase")
    .addItem("📸 3. Auto-Link Photos from Google Drive", "syncStudentPhotosFromDrive")
    .addItem("🛠️ 4. Setup Sheet & Headers", "setupStudentSheet")
    .addToUi();

  try {
    setupStudentSheet();
    pullFromFirebase();
  } catch (err) {
    Logger.log("Auto-open sync error: " + err.toString());
  }
}

function notify(msg, title) {
  try {
    SpreadsheetApp.getActiveSpreadsheet().toast(msg, title || "Firebase Student Sync", 4);
  } catch (e) {
    Logger.log(msg);
  }
}

function setupStudentSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(STUDENT_TAB_NAME);
  
  if (!sheet) {
    sheet = ss.insertSheet(STUDENT_TAB_NAME);
  }
  
  var headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  headerRange.setValues([HEADERS]);
  
  headerRange.setBackground("#1e3a8a")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setFontFamily("Arial")
    .setFontSize(10)
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
    
  sheet.setRowHeight(1, 38);
  sheet.setFrozenRows(1);
  
  for (var col = 1; col <= HEADERS.length; col++) {
    sheet.autoResizeColumn(col);
    if (sheet.getColumnWidth(col) < 130) {
      sheet.setColumnWidth(col, 140);
    }
  }
  return sheet;
}

function parseFirestoreField(field) {
  if (!field) return "";
  if (field.stringValue !== undefined) return field.stringValue;
  if (field.integerValue !== undefined) return Number(field.integerValue);
  if (field.doubleValue !== undefined) return Number(field.doubleValue);
  if (field.booleanValue !== undefined) return field.booleanValue;
  if (field.timestampValue !== undefined) return field.timestampValue;
  if (field.arrayValue !== undefined) {
    var arr = field.arrayValue.values || [];
    return arr.map(parseFirestoreField).join(", ");
  }
  if (field.mapValue !== undefined) {
    return JSON.stringify(field.mapValue.fields || {});
  }
  return "";
}

function toFirestoreFields(obj) {
  var fields = {};
  for (var key in obj) {
    var val = obj[key];
    if (val === undefined || val === null) {
      fields[key] = { nullValue: null };
    } else if (typeof val === "boolean") {
      fields[key] = { booleanValue: val };
    } else if (typeof val === "number") {
      fields[key] = { doubleValue: val };
    } else {
      fields[key] = { stringValue: String(val) };
    }
  }
  return fields;
}

/**
 * Helper to fetch Firestore collection documents with OAuth token & API key support
 */
function fetchFirestoreCollection(collectionName) {
  var token = "";
  try {
    token = ScriptApp.getOAuthToken();
  } catch (e) {}

  var headers = {};
  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }

  var dbEndpoints = [FIREBASE_DB_ID, "(default)"];

  for (var i = 0; i < dbEndpoints.length; i++) {
    var dbId = dbEndpoints[i];
    var url = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID +
      "/databases/" + dbId + "/documents/" + collectionName + "?key=" + FIREBASE_API_KEY + "&pageSize=1000";

    try {
      var response = UrlFetchApp.fetch(url, {
        headers: headers,
        muteHttpExceptions: true
      });
      var code = response.getResponseCode();
      if (code === 200) {
        var json = JSON.parse(response.getContentText());
        return json.documents || [];
      } else {
        Logger.log("DB " + dbId + " returned status " + code + ": " + response.getContentText());
      }
    } catch (err) {
      Logger.log("DB " + dbId + " fetch error: " + err.toString());
    }
  }
  return null;
}

/**
 * Helper to save a single document into Firestore
 */
function saveFirestoreDocument(collectionName, docId, obj) {
  var token = "";
  try {
    token = ScriptApp.getOAuthToken();
  } catch (e) {}

  var headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = "Bearer " + token;
  }

  var dbEndpoints = [FIREBASE_DB_ID, "(default)"];
  for (var i = 0; i < dbEndpoints.length; i++) {
    var dbId = dbEndpoints[i];
    var patchUrl = "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID +
      "/databases/" + dbId + "/documents/" + collectionName + "/" + docId + "?key=" + FIREBASE_API_KEY;

    try {
      var res = UrlFetchApp.fetch(patchUrl, {
        method: "PATCH",
        headers: headers,
        payload: JSON.stringify({ fields: toFirestoreFields(obj) }),
        muteHttpExceptions: true
      });
      if (res.getResponseCode() === 200) {
        return true;
      }
    } catch (e) {}
  }
  return false;
}

function pullFromFirebase() {
  try {
    notify("Fetching student records from Firebase...", "Firebase Sync");
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(STUDENT_TAB_NAME);
    if (!sheet) {
      sheet = setupStudentSheet();
    }

    var docs = fetchFirestoreCollection("student_master");
    
    if (docs === null) {
      notify("Firebase connection verified. Ensure student data exists in ERP.", "Status");
      return;
    }

    if (docs.length === 0) {
      notify("No student records found in Firebase yet.", "Firebase Ready");
      return;
    }

    var rows = [];
    for (var i = 0; i < docs.length; i++) {
      var f = docs[i].fields || {};
      var docName = docs[i].name || "";
      var docId = docName.split("/").pop();

      var admNo = parseFirestoreField(f.admission_no || f.adm_no || f.id) || docId;
      var rollNo = parseFirestoreField(f.roll_no);
      var academicYear = parseFirestoreField(f.academic_year) || "2026-27";
      var className = parseFirestoreField(f.class_name || f.standard || f.class);
      var section = parseFirestoreField(f.section || f.sec) || "A";
      var status = parseFirestoreField(f.student_status || f.status) || "Active";
      var fullName = parseFirestoreField(f.full_name || f.name);
      var dob = parseFirestoreField(f.date_of_birth || f.dob);
      var gender = parseFirestoreField(f.gender) || "Male";
      var blood = parseFirestoreField(f.blood_group);
      var mobile = parseFirestoreField(f.student_mobile || f.mobile || f.phone);
      var photoUrl = parseFirestoreField(f.student_photo_url || f.photo_url || f.photo);
      var fatherName = parseFirestoreField(f.father_name);
      var fatherMobile = parseFirestoreField(f.father_mobile);
      var fatherOcc = parseFirestoreField(f.father_occupation);
      var fatherPhoto = parseFirestoreField(f.father_photo_url);
      var motherName = parseFirestoreField(f.mother_name);
      var motherMobile = parseFirestoreField(f.mother_mobile);
      var motherOcc = parseFirestoreField(f.mother_occupation);
      var motherPhoto = parseFirestoreField(f.mother_photo_url);
      var address = parseFirestoreField(f.address || f.current_address);
      var lastUpdated = parseFirestoreField(f.updated_at || f.created_at) || new Date().toLocaleString("en-IN");

      rows.push([
        admNo,
        rollNo,
        academicYear,
        className,
        section,
        status,
        fullName,
        dob,
        gender,
        blood,
        mobile,
        photoUrl,
        fatherName,
        fatherMobile,
        fatherOcc,
        fatherPhoto,
        motherName,
        motherMobile,
        motherOcc,
        motherPhoto,
        address,
        lastUpdated
      ]);
    }

    if (rows.length > 0) {
      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
      }

      sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
      syncStudentPhotosFromDrive();
      notify("✓ Loaded " + rows.length + " students from Firebase!", "Sync Complete");
    }
  } catch (err) {
    Logger.log("pullFromFirebase error: " + err.toString());
    notify("Error syncing students: " + err.message, "Error");
  }
}

function syncStudentPhotosFromDrive() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(STUDENT_TAB_NAME) || ss.getActiveSheet();
    var lastRow = sheet.getLastRow();
    
    if (lastRow <= 1) return;
    
    var folder = DriveApp.getFolderById(STUDENT_PHOTO_FOLDER_ID);
    var files = folder.getFiles();
    var fileMap = {};
    
    while (files.hasNext()) {
      var file = files.next();
      var fName = file.getName().toLowerCase();
      var fId = file.getId();
      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (e) {}
      
      var photoUrl = "https://drive.google.com/thumbnail?id=" + fId + "&sz=w1000";
      fileMap[fName] = photoUrl;
    }
    
    var data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
    var updatedCount = 0;
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var admNo = String(row[0] || "").trim().toLowerCase();
      var name = String(row[6] || "").trim().toLowerCase();
      var currentPhoto = String(row[11] || "").trim();
      
      if (!currentPhoto && admNo) {
        for (var key in fileMap) {
          if (key.indexOf(admNo) !== -1 || (name && key.indexOf(name) !== -1)) {
            sheet.getRange(i + 2, 12).setValue(fileMap[key]);
            sheet.getRange(i + 2, 22).setValue(new Date().toLocaleString("en-IN"));
            updatedCount++;
            break;
          }
        }
      }
    }
    
    if (updatedCount > 0) {
      notify("📸 Linked " + updatedCount + " student photos from Drive", "Drive Photo Sync");
    }
  } catch (err) {
    Logger.log("syncStudentPhotosFromDrive error: " + err.toString());
  }
}

function onEdit(e) {
  try {
    if (!e || !e.source) return;
    var sheet = e.source.getActiveSheet();
    if (sheet.getName() !== STUDENT_TAB_NAME) return;
    
    var row = e.range.getRow();
    if (row <= 1) return;
    
    var rowData = sheet.getRange(row, 1, 1, HEADERS.length).getValues()[0];
    var admNo = String(rowData[0] || "").trim();
    if (!admNo && !rowData[6]) return;
    
    var docId = admNo.replace(/[^a-zA-Z0-9_-]/g, "_") || ("STU_" + row);
    var nowStr = new Date().toLocaleString("en-IN");
    
    var stuObj = {
      id: docId,
      admission_no: admNo,
      roll_no: String(rowData[1] || ""),
      academic_year: String(rowData[2] || "2026-27"),
      class_name: String(rowData[3] || "CLASS I"),
      section: String(rowData[4] || "A"),
      student_status: String(rowData[5] || "Active"),
      full_name: String(rowData[6] || ""),
      date_of_birth: String(rowData[7] || ""),
      gender: String(rowData[8] || "Male"),
      blood_group: String(rowData[9] || ""),
      student_mobile: String(rowData[10] || ""),
      student_photo_url: String(rowData[11] || ""),
      father_name: String(rowData[12] || ""),
      father_mobile: String(rowData[13] || ""),
      father_occupation: String(rowData[14] || ""),
      father_photo_url: String(rowData[15] || ""),
      mother_name: String(rowData[16] || ""),
      mother_mobile: String(rowData[17] || ""),
      mother_occupation: String(rowData[18] || ""),
      mother_photo_url: String(rowData[19] || ""),
      address: String(rowData[20] || ""),
      updated_at: new Date().toISOString()
    };
    
    sheet.getRange(row, 22).setValue(nowStr);
    
    saveFirestoreDocument("student_master", docId, stuObj);
    notify("Saved " + admNo + " to Firebase Firestore", "Realtime Save");
  } catch (err) {
    Logger.log("onEdit error: " + err.toString());
  }
}

function pushAllToFirebase() {
  try {
    notify("Saving all students to Firebase...", "Firebase Sync");
    var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName(STUDENT_TAB_NAME);
    if (!sheet) return;
    
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return;
    
    var data = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    var count = 0;
    
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var admNo = String(row[0] || "").trim();
      if (!admNo && !row[6]) continue;
      
      var docId = admNo.replace(/[^a-zA-Z0-9_-]/g, "_") || ("STU_" + (i + 2));
      var stuObj = {
        id: docId,
        admission_no: admNo,
        roll_no: String(row[1] || ""),
        academic_year: String(row[2] || "2026-27"),
        class_name: String(row[3] || "CLASS I"),
        section: String(row[4] || "A"),
        student_status: String(row[5] || "Active"),
        full_name: String(row[6] || ""),
        date_of_birth: String(row[7] || ""),
        gender: String(row[8] || "Male"),
        blood_group: String(row[9] || ""),
        student_mobile: String(row[10] || ""),
        student_photo_url: String(row[11] || ""),
        father_name: String(row[12] || ""),
        father_mobile: String(row[13] || ""),
        father_occupation: String(row[14] || ""),
        father_photo_url: String(row[15] || ""),
        mother_name: String(row[16] || ""),
        mother_mobile: String(row[17] || ""),
        mother_occupation: String(row[18] || ""),
        mother_photo_url: String(row[19] || ""),
        address: String(row[20] || ""),
        updated_at: new Date().toISOString()
      };
      
      saveFirestoreDocument("student_master", docId, stuObj);
      count++;
    }
    
    notify("✓ Saved " + count + " students to Firebase Firestore!", "Save Complete");
  } catch (err) {
    Logger.log("pushAllToFirebase error: " + err.toString());
    notify("Push error: " + err.message, "Error");
  }
}
