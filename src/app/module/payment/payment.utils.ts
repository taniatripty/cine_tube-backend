import PDFDocument from "pdfkit";

export type PaymentReceiptData = {
  customerName: string;
  customerEmail: string;
  paymentId: string;
  transactionId: string;
  itemName: string;
  purpose: string;
  amount: string;
  currency: string;
  paidAt: Date;
};

export const generatePaymentReceiptPdf = (
  payment: PaymentReceiptData,
): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    const margin = 52;
    const document = new PDFDocument({ size: "A4", margin });
    const chunks: Buffer[] = [];
    const contentWidth = document.page.width - margin * 2;

    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    const drawField = (label: string, value: string, y: number) => {
      document
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor("#64748b")
        .text(label.toUpperCase(), margin, y);

      const valueY = y + 13;
      document.font("Helvetica").fontSize(11).fillColor("#0f172a");
      const valueHeight = document.heightOfString(value, {
        width: contentWidth,
      });
      document.text(value, margin, valueY, {
        width: contentWidth,
      });

      return valueY + valueHeight + 24;
    };

    const drawDivider = (y: number) => {
      document
        .moveTo(margin, y)
        .lineTo(document.page.width - margin, y)
        .lineWidth(1)
        .strokeColor("#e2e8f0")
        .stroke();
    };

    const paidAt =
      payment.paidAt.toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";

    document.rect(0, 0, document.page.width, 174).fill("#172554");
    document
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#93c5fd")
      .text("CINETUBE  |  PAYMENT RECEIPT", margin, 42);
    document
      .fontSize(28)
      .fillColor("#ffffff")
      .text("Payment received", margin, 72, { width: contentWidth });
    document
      .font("Helvetica")
      .fontSize(11)
      .fillColor("#cbd5e1")
      .text(payment.itemName, margin, 115, { width: contentWidth });
    document.rect(margin, 157, 46, 3).fill("#38bdf8");

    const summaryY = 202;
    document
      .roundedRect(margin, summaryY, contentWidth, 94, 8)
      .fill("#f1f5f9");
    document
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor("#64748b")
      .text("AMOUNT PAID", margin + 18, summaryY + 18);
    document
      .fontSize(24)
      .fillColor("#0f172a")
      .text(
        `${payment.currency.toUpperCase()} ${payment.amount}`,
        margin + 18,
        summaryY + 38,
      );
    document
      .roundedRect(document.page.width - margin - 72, summaryY + 31, 54, 25, 12)
      .fill("#dcfce7");
    document
      .font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#15803d")
      .text("PAID", document.page.width - margin - 62, summaryY + 39);

    document
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#172554")
      .text("CUSTOMER", margin, 330);
    let detailsY = drawField("Name", payment.customerName, 354);
    detailsY = drawField("Email", payment.customerEmail, detailsY);

    drawDivider(detailsY + 12);
    document
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#172554")
      .text("PAYMENT DETAILS", margin, detailsY + 40);
    detailsY = drawField("Item", payment.itemName, detailsY + 66);
    detailsY = drawField("Payment type", payment.purpose, detailsY);
    detailsY = drawField("Paid at", paidAt, detailsY);

    drawDivider(detailsY + 12);
    document
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#172554")
      .text("TRANSACTION REFERENCES", margin, detailsY + 40);
    detailsY = drawField("Payment ID", payment.paymentId, detailsY + 66);
    drawField("Transaction ID", payment.transactionId, detailsY);

    const footerY = document.page.height - 54;
    drawDivider(footerY - 12);
    document
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#64748b")
      .text("Thank you for choosing CineTube.", margin, footerY, {
        width: contentWidth,
        align: "center",
      });

    document.end();
  });
};