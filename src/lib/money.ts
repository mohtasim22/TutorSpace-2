// Prices are whole taka. Bangladesh groups digits in lakhs: ৳1,00,000.
export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}