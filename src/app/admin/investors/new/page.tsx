import { redirect } from "next/navigation";

/** The form now opens in a modal on the investor list; old links land there with it open. */
export default function AdminNewInvestorPage() {
  redirect("/admin/investors?new=1");
}
