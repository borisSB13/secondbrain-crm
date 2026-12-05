"use client";
import { useOptimistic, useTransition } from "react";
import { Star } from "@/components/Badge";
import { toggleKeyPeople } from "@/app/actions/contacts";

export default function KeyPeopleStar({ id, on }: { id: string; on: boolean }) {
  const [opt, setOpt] = useOptimistic(on);
  const [, start] = useTransition();
  return <Star on={opt} onClick={() => start(async () => { setOpt(!opt); await toggleKeyPeople(id); })} />;
}
