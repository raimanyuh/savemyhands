import type { Metadata } from "next";
import PredrawTrainer from "@/components/trainer/PredrawTrainer";

export const metadata: Metadata = { title: "Pre-draw trainer", robots: { index: false } };

// The existing /dashboard proxy requires sign-in for this route. Practice
// uses the bundled scenario bank and does not read or write saved hands.
export default function TrainerPage() {
  return <PredrawTrainer />;
}
