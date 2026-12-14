
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
import ExcelJS from "exceljs";
import JSZip from "jszip";

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  });

function addExcelSection(sheet, title) {
  const row = sheet.addRow([title]);
  sheet.mergeCells(row.number, 1, row.number, 7);

  row.height = 25;
  row.getCell(1).font = {
    bold: true,
    size: 12,
    color: { argb: "FFFFFFFF" }
  };
  row.getCell(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" }
  };
  row.getCell(1).alignment = { vertical: "middle" };

  sheet.addRow([]);
}

function addExcelDetail(sheet, label, value) {
  const row = sheet.addRow([label, value ?? "-"]);
  sheet.mergeCells(row.number, 2, row.number, 7);

  row.getCell(1).font = {
    bold: true,
    color: { argb: "FF334155" }
  };
  row.getCell(2).alignment = {
    wrapText: true,
    vertical: "top"
  };
  row.getCell(1).border = row.getCell(2).border = {
    bottom: { style: "thin", color: { argb: "FFE2E8F0" } }
  };
}

function formatExcelDate(value, options = {}) {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleDateString("en-IN", options);
}


const addSignatureImage = async (workbook, sheet, dataUrl) => {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) {
    return false;
  }

  try {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);

    // Convert to PNG for Excel compatibility
    const base64 = canvas.toDataURL("image/png").split(",")[1];

    const imageId = workbook.addImage({
      base64,
      extension: "png"
    });

    const row = sheet.lastRow.number + 1;

    sheet.getCell(row, 1).value = "Signature";
    sheet.getRow(row).height = 60;

    sheet.addImage(imageId, {
      tl: { col: 1, row: row - 1 },
      ext: { width: 180, height: 65 }
    });

    return true;
  } catch (error) {
    console.error("Signature image error:", error);
    return false;
  }
};

const numberToIndianWords = (amount) => {
  const ones = [
    "", "One", "Two", "Three", "Four", "Five",
    "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen",
    "Fifteen", "Sixteen", "Seventeen", "Eighteen",
    "Nineteen"
  ];

  const tens = [
    "", "", "Twenty", "Thirty", "Forty",
    "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
  ];

  const convert = (num) => {
    if (num === 0) return "";
    if (num < 20) return ones[num];

    if (num < 100) {
      return tens[Math.floor(num / 10)] +
        (num % 10 ? " " + ones[num % 10] : "");
    }

    const scales = [
      [10000000, "Crore"],
      [100000, "Lakh"],
      [1000, "Thousand"],
      [100, "Hundred"]
    ];

    for (const [value, label] of scales) {
      if (num >= value) {
        const count = Math.floor(num / value);
        const remainder = num % value;

        return convert(count) + " " + label +
          (remainder ? " " + convert(remainder) : "");
      }
    }

    return "";
  };

  const totalPaise = Math.round(Number(amount || 0) * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  let result = "Rupees " + (convert(rupees) || "Zero");

  if (paise > 0) {
    result += " and " + convert(paise) + " Paise";
  }

  return result + " Only";
};


async function createInvoiceExcel(invoiceId) {
  const data = await apiRequest(`/accounts/invoices/${invoiceId}`);
  const invoice = data.invoice;
  const items = data.items || [];
  const comments = data.comments || [];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Process9 Accounts";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Invoice Details", {
    pageSetup: {
      orientation: "landscape",
      fitToPage: true
    }
  });

  sheet.columns = [
    { width: 23 },
    { width: 20 },
    { width: 20 },
    { width: 20 },
    { width: 18 },
    { width: 18 },
    { width: 20 }
  ];

  // Invoice heading
  const heading = sheet.addRow(["INVOICE DETAILS"]);
  sheet.mergeCells(heading.number, 1, heading.number, 7);
  heading.height = 32;
  heading.getCell(1).font = {
    bold: true,
    size: 18,
    color: { argb: "FF1D4ED8" }
  };
  heading.getCell(1).alignment = {
    horizontal: "center",
    vertical: "middle"
  };

  const subHeading = sheet.addRow([invoice.invoice_number || ""]);
  sheet.mergeCells(subHeading.number, 1, subHeading.number, 7);
  subHeading.getCell(1).font = { bold: true, size: 13 };
  subHeading.getCell(1).alignment = { horizontal: "center" };

  sheet.addRow([]);

  // Vendor information
  addExcelSection(sheet, "BILL FROM");
  addExcelDetail(sheet, "Vendor Name", invoice.vendor_name);
  addExcelDetail(sheet, "Email", invoice.vendor_email);
  addExcelDetail(sheet, "Address", invoice.vendor_address);
  addExcelDetail(sheet, "PAN", invoice.pan_number);
  addExcelDetail(sheet, "Vendor GSTIN", invoice.vendor_gst_number);

  // Bank details
  addExcelSection(sheet, "BANK DETAILS");
  addExcelDetail(sheet, "Account Holder", invoice.account_holder_name);
  addExcelDetail(sheet, "Bank", invoice.bank_name);
  addExcelDetail(sheet, "Account Number", invoice.bank_account_number);
  addExcelDetail(sheet, "IFSC", invoice.ifsc_code);
  addExcelDetail(sheet, "Branch", invoice.bank_branch);
  addExcelDetail(sheet, "City", invoice.bank_city);
  addExcelDetail(sheet, "Account Type", invoice.account_type);

  // Invoice information
  addExcelSection(sheet, "INVOICE INFORMATION");
  addExcelDetail(sheet, "Invoice Number", invoice.invoice_number);
  addExcelDetail(
    sheet,
    "Invoice Date",
    formatExcelDate(invoice.invoice_date)
  );
  addExcelDetail(
    sheet,
    "Invoice Month",
    formatExcelDate(invoice.invoice_month, {
      month: "long",
      year: "numeric"
    })
  );

  addExcelDetail(sheet, "Bill To", invoice.bill_to_name);
  addExcelDetail(sheet, "Bill To Address", invoice.bill_to_address);
  addExcelDetail(sheet, "Company GSTIN", "06AAFCP9379M1ZL");
  addExcelDetail(sheet, "Terms", invoice.terms);

  // Invoice items
  addExcelSection(sheet, "INVOICE ITEMS");

  const itemHeader = sheet.addRow([
    "Project",
    "Task",
    "Source Language",
    "Target Language",
    "Unit Price",
    "Qty (Words)",
    "Amount"
  ]);

  itemHeader.height = 28;
  itemHeader.eachCell((cell) => {
    cell.font = {
      bold: true,
      color: { argb: "FFFFFFFF" }
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF475569" }
    };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true
    };
    cell.border = {
      top: { style: "thin" },
      bottom: { style: "thin" },
      left: { style: "thin" },
      right: { style: "thin" }
    };
  });

  items.forEach((item) => {
    const row = sheet.addRow([
      item.project_name || "-",
      item.task_name || "-",
      item.source_language || "-",
      item.target_language || "-",
      Number(item.unit_price || 0),
      Number(item.quantity_words || 0),
      Number(item.line_total || 0)
    ]);

    row.eachCell((cell, columnNumber) => {
      cell.alignment = {
        vertical: "middle",
        wrapText: true
      };
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } }
      };

      if ([5, 7].includes(columnNumber)) {
        cell.numFmt = '"₹"#,##,##0.00';
      }
    });
  });

  const totalRow = sheet.addRow([
    "", "", "", "", "", "Total Invoice Amount",
    Number(invoice.total_amount || 0)
  ]);

  totalRow.getCell(6).font = { bold: true };
  totalRow.getCell(7).font = { bold: true };
  totalRow.getCell(7).numFmt = '"₹"#,##,##0.00';

  addExcelDetail(
    sheet,
    "Amount in Words",
    numberToIndianWords(invoice.total_amount)
  );
  // // Comments
  // addExcelSection(sheet, "INVOICE COMMENTS");

  // if (comments.length) {
  //   comments.forEach((comment) => {
  //     addExcelDetail(
  //       sheet,
  //       `${comment.author_name || "User"} (${comment.author_role || "staff"})`,
  //       `${comment.message || ""} | ${formatExcelDate(
  //         comment.created_at,
  //         {
  //           day: "2-digit",
  //           month: "short",
  //           year: "numeric"
  //         }
  //       )}`
  //     );
  //   });
  // } else {
  //   addExcelDetail(sheet, "Comments", "No comments available");
  // }

  // Vendor signature
  addExcelSection(sheet, "VENDOR SIGNATURE");


  addExcelSection(sheet, "VENDOR SIGNATURE");

  const signatureAdded = await addSignatureImage(
    workbook,
    sheet,
    invoice.vendor_signature
  );

  if (!signatureAdded) {
    addExcelDetail(sheet, "Signature", "Not Available");
  }


  // // Payment information
  // addExcelSection(sheet, "PAYMENT INFORMATION");
  // addExcelDetail(
  //   sheet,
  //   "Status",
  //   invoice.status === "paid" ? "PAID" : "PENDING PAYMENT"
  // );
  // addExcelDetail(
  //   sheet,
  //   "Invoice Amount",
  //   Number(invoice.total_amount || 0)
  // );
  // addExcelDetail(
  //   sheet,
  //   "TDS Amount",
  //   Number(invoice.tds_amount || 0)
  // );
  // addExcelDetail(
  //   sheet,
  //   "Net Paid Amount",
  //   Number(invoice.net_paid_amount || 0)
  // );
  // addExcelDetail(
  //   sheet,
  //   "Payment Date",
  //   formatExcelDate(invoice.payment_date)
  // );
  // addExcelDetail(sheet, "Payment Mode", invoice.payment_mode);
  // addExcelDetail(
  //   sheet,
  //   "Transaction / UTR Reference",
  //   invoice.payment_reference
  // );
  // addExcelDetail(sheet, "Accounts Note", invoice.accounts_note);

  // General worksheet formatting
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.alignment = {
        ...cell.alignment,
        vertical: "middle",
        wrapText: true
      };
    });
  });

  return workbook.xlsx.writeBuffer();
}

const styles = {
  page: {
    maxWidth: "1200px",
    margin: "0 auto",
    padding: "30px 20px"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "16px",
    flexWrap: "wrap"
  },
  muted: {
    color: "#64748b",
    fontSize: "14px"
  },
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
    gap: "16px",
    margin: "25px 0"
  },
  card: {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px",
    padding: "20px"
  },
  tableWrap: {
    overflowX: "auto",
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: "12px"
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: "750px"
  },
  th: {
    textAlign: "left",
    padding: "14px",
    background: "#f8fafc",
    color: "#475569",
    fontSize: "13px",
    borderBottom: "1px solid #e2e8f0"
  },
  td: {
    padding: "14px",
    borderBottom: "1px solid #e2e8f0",
    fontSize: "14px"
  },
  button: {
    background: "#1d4ed8",
    color: "#fff",
    border: 0,
    padding: "10px 16px",
    borderRadius: "8px",
    cursor: "pointer",
    textDecoration: "none",
    display: "inline-block"
  },
  input: {
    padding: "10px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px"
  },
  filters: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    alignItems: "end",
    gap: "16px",
    margin: "22px 0 14px"
  },
  filterGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "7px",
    minWidth: 0
  },
  filterLabel: {
    fontSize: "14px",
    fontWeight: 600,
    color: "#344054"
  },
  filterInput: {
    width: "100%",
    height: "44px",
    boxSizing: "border-box",
    padding: "0 12px",
    border: "1px solid #d0d5dd",
    borderRadius: "8px",
    background: "#fff",
    color: "#344054",
    fontSize: "14px",
    outline: "none"
  },
  resetButton: {
    height: "44px",
    padding: "0 20px",
    border: "1px solid #d0d5dd",
    borderRadius: "8px",
    background: "#fff",
    color: "#344054",
    fontWeight: 600,
    cursor: "pointer"
  }
};

export default function AccountsDashboard() {
  const { logout } = useAuth();

  const [invoices, setInvoices] = useState([]);
  const [month, setMonth] = useState(
    new Date().toISOString().slice(0, 7)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState([]);
  const [bulkPaying, setBulkPaying] = useState(false);
  const [notice, setNotice] = useState("");

  const [vendorSearch, setVendorSearch] = useState("");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [consolidatedExporting, setConsolidatedExporting] = useState(false);

  async function loadInvoices(selectedMonth = month) {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest(
        `/accounts/dashboard?month=${selectedMonth}`,
        { method: "GET" }
      );

      setInvoices(data.invoices || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelectedInvoiceIds([]);
    setNotice("");
    loadInvoices(month);
  }, [month]);

  // Dashboard statistics remain based on all invoices
  const pending = invoices.filter(
    (invoice) => invoice.status === "forwarded_to_accounts"
  );

  const paid = invoices.filter(
    (invoice) => invoice.status === "paid"
  );

  const totalPending = pending.reduce(
    (sum, invoice) => sum + Number(invoice.total_amount || 0),
    0
  );

  // Apply filters only to the invoice table
  const filteredInvoices = invoices.filter((invoice) => {
    const matchesVendor = (invoice.vendor_name || "")
      .toLowerCase()
      .includes(vendorSearch.toLowerCase().trim());

    const matchesInvoice = (invoice.invoice_number || "")
      .toLowerCase()
      .includes(invoiceSearch.toLowerCase().trim());

    const matchesStatus =
      statusFilter === "all" || invoice.status === statusFilter;

    return matchesVendor && matchesInvoice && matchesStatus;
  });

  // Only pending invoices can be selected for bulk payment
  const selectableFilteredInvoices = filteredInvoices.filter(
    (invoice) => invoice.status === "forwarded_to_accounts"
  );

  const allFilteredSelected =
    selectableFilteredInvoices.length > 0 &&
    selectableFilteredInvoices.every((invoice) =>
      selectedInvoiceIds.includes(invoice.id)
    );

  function toggleInvoiceSelection(invoiceId, checked) {
    setSelectedInvoiceIds((previous) => {
      if (checked) {
        return previous.includes(invoiceId)
          ? previous
          : [...previous, invoiceId];
      }

      return previous.filter((id) => id !== invoiceId);
    });
  }

  function toggleSelectAll(checked) {
    const visiblePendingIds = selectableFilteredInvoices.map(
      (invoice) => invoice.id
    );

    setSelectedInvoiceIds((previous) => {
      if (checked) {
        return [
          ...new Set([...previous, ...visiblePendingIds])
        ];
      }

      return previous.filter(
        (id) => !visiblePendingIds.includes(id)
      );
    });
  }

  async function downloadFilteredInvoices() {
    if (!filteredInvoices.length || exporting) return;

    try {
      setExporting(true);
      setError("");

      const zip = new JSZip();

      for (const invoice of filteredInvoices) {
        const excelBuffer = await createInvoiceExcel(invoice.id);

        const safeInvoiceNumber = (
          invoice.invoice_number || `Invoice_${invoice.id}`
        ).replace(/[<>:"/\\|?*]/g, "_");

        zip.file(`${safeInvoiceNumber}.xlsx`, excelBuffer);
      }

      const zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "DEFLATE",
        compressionOptions: { level: 6 }
      });

      const downloadUrl = URL.createObjectURL(zipBlob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = `Invoices_${month || "All_Months"}.zip`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error("Invoice export error:", err);
      setError(err.message || "Unable to export invoices.");
    } finally {
      setExporting(false);
    }
  }


  async function downloadConsolidatedReport() {
    if (!filteredInvoices.length || consolidatedExporting) return;

    try {
      setConsolidatedExporting(true);
      setError("");
      setNotice("");

      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Process9 Accounts";
      workbook.created = new Date();

      const sheet = workbook.addWorksheet("Consolidated Report", {
        views: [{ state: "frozen", ySplit: 1 }],
        autoFilter: "A1:Z1"
      });

      const headers = [
        "S.No.",
        "Invoice Number",
        "Invoice Month",
        "Invoice Date",
        "Invoice Status",
        "Vendor Name",
        "Vendor Email",
        "Vendor Address",
        "PAN",
        "Vendor GSTIN",
        "Company GSTIN",
        "Account Holder Name",
        "Bank Name",
        "Account Number",
        "IFSC Code",
        "Branch",
        "Bank City",
        "Account Type",
        "Total Invoice Amount (Rs.)",
        "TDS Rate (%)",
        "TDS Amount (Rs.)",
        "Net Payable (Rs.)",
        "Payment Mode",
        "Transaction / UTR Reference",
        "Payment Date",
        "Accounts Note",
        "Invoice Terms",
        "Vendor Signature"
      ];

      sheet.columns = [
        { width: 8 },
        { width: 25 },
        { width: 16 },
        { width: 16 },
        { width: 22 },
        { width: 25 },
        { width: 30 },
        { width: 40 },
        { width: 16 },
        { width: 20 },
        { width: 20 },
        { width: 25 },
        { width: 22 },
        { width: 22 },
        { width: 18 },
        { width: 20 },
        { width: 18 },
        { width: 18 },
        { width: 24 },
        { width: 15 },
        { width: 20 },
        { width: 22 },
        { width: 18 },
        { width: 30 },
        { width: 18 },
        { width: 35 },
        { width: 35 },
        { width: 22 }
      ];

      const headerRow = sheet.addRow(headers);

      headerRow.height = 35;

      headerRow.eachCell(cell => {
        cell.font = {
          bold: true,
          color: { argb: "FFFFFFFF" },
          size: 10
        };

        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF1D4ED8" }
        };

        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true
        };

        cell.border = {
          top: { style: "thin" },
          bottom: { style: "thin" },
          left: { style: "thin" },
          right: { style: "thin" }
        };
      });

      for (const [index, listInvoice] of filteredInvoices.entries()) {
        const data = await apiRequest(
          `/accounts/invoices/${listInvoice.id}`
        );

        const invoice = data.invoice || {};

        const totalAmount = Number(invoice.total_amount || 0);
        const tdsAmount = Number(invoice.tds_amount || 0);

        // Use saved TDS rate when available.
        // Otherwise derive it from the saved TDS amount.
        const tdsRate =
          invoice.tds_percentage ??
          invoice.tds_rate ??
          (
            tdsAmount > 0 && totalAmount > 0
              ? (tdsAmount / totalAmount) * 100
              : 2
          );

        // Same fallback calculation as the dashboard.
        const netPayable =
          invoice.net_paid_amount != null
            ? Number(invoice.net_paid_amount)
            : totalAmount - (
              tdsAmount > 0
                ? tdsAmount
                : totalAmount * 0.02
            );

        const row = sheet.addRow([
          index + 1,
          invoice.invoice_number || "-",
          formatExcelDate(invoice.invoice_month, {
            month: "long",
            year: "numeric"
          }),
          formatExcelDate(invoice.invoice_date),
          invoice.status || "-",
          invoice.vendor_name || "-",
          invoice.vendor_email || "-",
          invoice.vendor_address || "-",
          invoice.pan_number || "-",
          invoice.vendor_gst_number || "-",
          "06AAFCP9379M1ZL",
          invoice.account_holder_name || "-",
          invoice.bank_name || "-",
          invoice.bank_account_number || "-",
          invoice.ifsc_code || "-",
          invoice.bank_branch || "-",
          invoice.bank_city || "-",
          invoice.account_type || "-",
          totalAmount,
          Number(tdsRate),
          tdsAmount,
          netPayable,
          invoice.payment_mode || "-",
          invoice.payment_reference || "-",
          formatExcelDate(invoice.payment_date),
          invoice.accounts_note || "-",
          invoice.terms || "-",
          ""

        ]);

        row.height = 50;

        row.eachCell(cell => {
          cell.alignment = {
            vertical: "middle",
            wrapText: true
          };

          cell.border = {
            bottom: {
              style: "thin",
              color: { argb: "FFE2E8F0" }
            }
          };
        });

        // Currency formatting
       
// Embed actual vendor signature image in Excel
if (invoice.vendor_signature) {
  try {
    const signature = invoice.vendor_signature;

    const match = signature.match(
      /^data:image\/(png|jpeg|jpg);base64,([\s\S]+)$/i
    );

    if (match) {
      // ExcelJS expects "jpeg", not "jpg"
      const extension =
        match[1].toLowerCase() === "jpg"
          ? "jpeg"
          : match[1].toLowerCase();

      const base64 = match[2].replace(/\s/g, "");

      const imageId = workbook.addImage({
        base64,
        extension
      });

      // Column AB = zero-based column 27
      sheet.addImage(imageId, {
        tl: {
          col: 27,
          row: row.number - 1
        },
        ext: {
          width: 120,
          height: 45
        }
      });

      row.height = 55;
    } else {
      console.warn(
        "Unsupported signature format:",
        invoice.invoice_number
      );
    }
  } catch (imageError) {
    console.error(
      `Unable to add signature for ${invoice.invoice_number}:`,
      imageError
    );
  }
}

        [19, 21, 22].forEach(column => {
          row.getCell(column).numFmt = '"₹"#,##,##0.00';
        });

        row.getCell(20).numFmt = '0.00"%"';
      }

      // Summary row
      const summaryRow = sheet.addRow([
        "",
        "TOTAL",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "Grand Total",
        {
          formula: `SUM(S2:S${sheet.rowCount})`
        },
        "",
        {
          formula: `SUM(U2:U${sheet.rowCount})`
        },
        {
          formula: `SUM(V2:V${sheet.rowCount})`
        }
      ]);

      summaryRow.font = { bold: true };

      summaryRow.eachCell(cell => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFDBEAFE" }
        };

        cell.alignment = {
          vertical: "middle",
          wrapText: true
        };
      });

      [19, 21, 22].forEach(column => {
        summaryRow.getCell(column).numFmt = '"₹"#,##,##0.00';
      });

      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: headers.length }
      };

      sheet.pageSetup.orientation = "landscape";
      sheet.pageSetup.fitToPage = true;
      sheet.pageSetup.fitToWidth = 1;

      const buffer = await workbook.xlsx.writeBuffer();

      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      });

      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = downloadUrl;
      link.download = `Consolidated_Report_${month || "All_Months"}.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(downloadUrl);

      setNotice("Consolidated report downloaded successfully.");

    } catch (err) {
      console.error("Consolidated report error:", err);
      setError(err.message || "Unable to generate consolidated report.");
    } finally {
      setConsolidatedExporting(false);
    }
  }


  async function handleBulkMarkPaid() {
    if (!selectedInvoiceIds.length || bulkPaying) return;

    try {
      setBulkPaying(true);
      setError("");
      setNotice("");

      const response = await apiRequest(
        "/accounts/invoices/bulk-mark-paid",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            invoiceIds: selectedInvoiceIds
          })
        }
      );

      setSelectedInvoiceIds([]);

      setNotice(
        `${response.paidCount || 0} invoice(s) marked as paid.` +
        (response.skippedCount
          ? ` ${response.skippedCount} invoice(s) skipped.`
          : "")
      );

      await loadInvoices(month);
    } catch (err) {
      setError(
        err.message || "Unable to mark invoices as paid."
      );
    } finally {
      setBulkPaying(false);
    }
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <img
            src="/process9-logo.webp"
            alt="Process9"
            style={{
              width: "220px",
              maxWidth: "100%",
              height: "auto",
              objectFit: "contain",
              display: "block",
              marginBottom: "18px"
            }}
          />

          <h1 style={{ margin: 0 }}>Accounts Dashboard</h1>
          <p style={styles.muted}>
            Review forwarded invoices and manage vendor payments.
          </p>
        </div>

        <button
          style={{ ...styles.button, background: "#475569" }}
          onClick={logout}
        >
          Logout
        </button>
      </div>

      {/* Month Filter */}
      <div style={{ marginTop: "25px" }}>
        <label
          style={{
            display: "block",
            marginBottom: "8px",
            fontWeight: 600
          }}
        >
          Filter by invoice month
        </label>

        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={styles.input}
        />
      </div>

      {/* Dashboard Statistics */}
      <div style={styles.cards}>
        <div style={styles.card}>
          <p style={styles.muted}>Total Forwarded</p>
          <h2>{invoices.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Pending Payments</p>
          <h2>{pending.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Paid Invoices</p>
          <h2>{paid.length}</h2>
        </div>

        <div style={styles.card}>
          <p style={styles.muted}>Pending Invoice Amount</p>
          <h2 style={{ fontSize: "22px" }}>
            {money(totalPending)}
          </h2>
        </div>
      </div>

      {/* Invoices Header and Actions */}
      <div style={styles.header}>
        <h2>Invoices</h2>

        <div
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap"
          }}
        >
          <button
            style={{
              ...styles.button,
              background:
                !selectedInvoiceIds.length || bulkPaying
                  ? "#94a3b8"
                  : "#15803d",
              cursor:
                !selectedInvoiceIds.length || bulkPaying
                  ? "not-allowed"
                  : "pointer"
            }}
            onClick={handleBulkMarkPaid}
            disabled={!selectedInvoiceIds.length || bulkPaying}
          >
            {bulkPaying
              ? "Processing Payments..."
              : `Mark Selected as Paid (${selectedInvoiceIds.length})`}
          </button>

          <button
            style={{
              ...styles.button,
              background:
                exporting || !filteredInvoices.length
                  ? "#94a3b8"
                  : "#15803d",
              cursor:
                exporting || !filteredInvoices.length
                  ? "not-allowed"
                  : "pointer"
            }}
            onClick={downloadFilteredInvoices}
            disabled={exporting || !filteredInvoices.length}
          >
            {exporting
              ? "Preparing Excel Files..."
              : `Download All Invoices (${filteredInvoices.length})`}
          </button>

          <button
            style={{
              ...styles.button,
              background:
                consolidatedExporting || !filteredInvoices.length
                  ? "#94a3b8"
                  : "#1d4ed8",
              cursor:
                consolidatedExporting || !filteredInvoices.length
                  ? "not-allowed"
                  : "pointer"
            }}
            onClick={downloadConsolidatedReport}
            disabled={consolidatedExporting || !filteredInvoices.length}
          >
            {consolidatedExporting
              ? "Generating Report..."
              : "Download Consolidated Report"}
          </button>

          <button
            style={{
              ...styles.button,
              background: "#475569"
            }}
            onClick={() => loadInvoices()}
            disabled={loading || bulkPaying}
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={styles.filters}>
        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Vendor Name</label>
          <input
            type="text"
            placeholder="Search vendor name..."
            value={vendorSearch}
            onChange={(e) => setVendorSearch(e.target.value)}
            style={styles.filterInput}
          />
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Invoice Number</label>
          <input
            type="text"
            placeholder="Search invoice number..."
            value={invoiceSearch}
            onChange={(e) => setInvoiceSearch(e.target.value)}
            style={styles.filterInput}
          />
        </div>

        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>Invoice Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={styles.filterInput}
          >
            <option value="all">All Statuses</option>
            <option value="forwarded_to_accounts">
              Forwarded to Accounts
            </option>
            <option value="paid">Paid</option>
          </select>
        </div>

        <button
          type="button"
          style={styles.resetButton}
          onClick={() => {
            setVendorSearch("");
            setInvoiceSearch("");
            setStatusFilter("all");
          }}
        >
          Reset Filters
        </button>
      </div>

      <p style={{ ...styles.muted, marginBottom: "16px" }}>
        Showing {filteredInvoices.length} of {invoices.length} invoices
      </p>

      {error && (
        <p style={{ color: "#dc2626", margin: "16px 0" }}>
          {error}
        </p>
      )}

      {notice && (
        <p style={{ color: "#15803d", margin: "16px 0" }}>
          {notice}
        </p>
      )}

      {loading ? (
        <p>Loading invoices...</p>
      ) : invoices.length === 0 ? (
        <div style={styles.card}>
          <p>No forwarded or paid invoices found for this month.</p>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div style={styles.card}>
          <p>No invoices found for the selected filters.</p>
        </div>
      ) : (
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={(e) =>
                      toggleSelectAll(e.target.checked)
                    }
                    disabled={!selectableFilteredInvoices.length}
                    title="Select all filtered pending invoices"
                  />
                </th>

                <th style={styles.th}>Invoice Number</th>
                <th style={styles.th}>Vendor</th>
                <th style={styles.th}>Invoice Month</th>
                <th style={styles.th}>Amount</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td style={styles.td}>
                    <input
                      type="checkbox"
                      checked={selectedInvoiceIds.includes(invoice.id)}
                      disabled={
                        invoice.status !== "forwarded_to_accounts"
                      }
                      onChange={(e) =>
                        toggleInvoiceSelection(
                          invoice.id,
                          e.target.checked
                        )
                      }
                      title={
                        invoice.status === "paid"
                          ? "This invoice is already paid"
                          : "Select invoice"
                      }
                    />
                  </td>

                  <td style={styles.td}>
                    <strong>{invoice.invoice_number}</strong>
                  </td>

                  <td style={styles.td}>
                    {invoice.vendor_name}
                    <div style={styles.muted}>
                      {invoice.vendor_email}
                    </div>
                  </td>

                  <td style={styles.td}>
                    {invoice.invoice_month
                      ? new Date(
                        invoice.invoice_month
                      ).toLocaleDateString("en-IN", {
                        month: "short",
                        year: "numeric"
                      })
                      : "-"}
                  </td>

                  <td style={styles.td}>
                    {money(
                      invoice.net_paid_amount ??
                      (
                        Number(invoice.total_amount || 0) -
                        (
                          Number(invoice.tds_amount || 0) > 0
                            ? Number(invoice.tds_amount)
                            : Number(invoice.total_amount || 0) * 0.02
                        )
                      )
                    )}
                  </td>

                  <td style={styles.td}>
                    <span
                      style={{
                        color:
                          invoice.status === "paid"
                            ? "#15803d"
                            : "#b45309",
                        fontWeight: 600
                      }}
                    >
                      {invoice.status === "paid"
                        ? "Paid"
                        : "Pending Payment"}
                    </span>
                  </td>

                  <td style={styles.td}>
                    <Link
                      to={`/accounts/invoices/${invoice.id}`}
                      style={styles.button}
                    >
                      View Invoice
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
