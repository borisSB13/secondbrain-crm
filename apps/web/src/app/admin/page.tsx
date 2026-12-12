import { redirect } from "next/navigation";

/** /admin ouvre le premier onglet : Import de contacts. */
export default function AdminHome() { redirect("/admin/import"); }
