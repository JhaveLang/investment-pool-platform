import { redirect } from "next/navigation";

/** The form now opens in a modal on the news list; old links land there with it open. */
export default function AdminNewNewsPage() {
  redirect("/admin/news?new=1");
}
