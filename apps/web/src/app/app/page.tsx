import { redirect } from "next/navigation";

/** Point d'entrée de la version light (app mobile) : la liste d'appels. */
export default function AppHome() { redirect("/app/chasse"); }
