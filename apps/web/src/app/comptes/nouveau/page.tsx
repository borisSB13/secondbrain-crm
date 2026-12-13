import { redirect } from "next/navigation";

/** Ancienne page « Nouveau compte » : la création se fait désormais en pop-up depuis la liste. */
export default function NewAccountPage() { redirect("/comptes?nouveau=1"); }
