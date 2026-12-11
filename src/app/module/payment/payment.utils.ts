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
    const document = new PDFDocument({ size: "A4", margin: 52 });
    const chunks: Buffer[] = [];

    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    document
      .fillColor("#172554")
      .fontSize(22)
      .text("CineTube Payment Receipt");
    document.moveDown(0.5);
    document
      .fillColor("#15803d")
      .fontSize(13)
      .text("Payment confirmed");
    document.moveDown(1.5);

    document.fillColor("#111827").fontSize(11);
    document.text(`Customer: ${payment.customerName}`);
    document.text(`Email: ${payment.customerEmail}`);
    document.moveDown();
    document.text(`Item: ${payment.itemName}`);
    document.text(`Payment type: ${payment.purpose}`);
    document.text(
      `Amount paid: ${payment.currency.toUpperCase()} ${payment.amount}`,
    );
    document.text(
      `Paid at: ${payment.paidAt.toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      })} UTC`,
    );
    document.moveDown();
    document.text(`Payment ID: ${payment.paymentId}`);
    document.text(`Transaction ID: ${payment.transactionId}`);
    document.moveDown(2);
    document
      .fillColor("#4b5563")
      .fontSize(9)
      .text("Thank you for choosing CineTube.");
    document.end();
  });
};