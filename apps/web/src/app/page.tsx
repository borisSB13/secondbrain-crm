import { redirect } from "next/navigation";

/** Plus de dashboard : la racine renvoie vers les comptes. */
export default function Home() {
  redirect("/comptes");
}
