import { notFound } from "next/navigation";
import { isMobilletWebEnabled } from "../../lib/mobillet";
import { MobilletTestClient } from "./mobillet-test-client";

export const dynamic = "force-dynamic";

export default function MobilletTestPage() {
  if (!isMobilletWebEnabled()) {
    notFound();
  }
  return <MobilletTestClient />;
}
