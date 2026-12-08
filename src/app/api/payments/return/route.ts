import { NextResponse, type NextRequest } from "next/server";
import { paymentReturnPath } from "@/server/payments/return";

// SSLCommerz sends the student's browser back here with a POST after paying, failing or
// cancelling. 303 turns it into a normal page visit (GET) of the class page.
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  const field = (name: string) => {
    const value = form?.get(name);
    return typeof value === "string" ? value : "";
  };
  const path = await paymentReturnPath(
    { tranId: field("tran_id"), valId: field("val_id") },
    request.nextUrl.searchParams.get("result"),
  );
  return NextResponse.redirect(new URL(path, request.url), 303);
}
