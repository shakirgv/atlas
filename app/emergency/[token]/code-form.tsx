"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { enterEmergencyCode, type CodeState } from "./actions";

export function EmergencyCodeForm({ token }: { token: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<CodeState, FormData>(enterEmergencyCode, undefined);
  useEffect(() => {
    if (state && "ok" in state) router.refresh();
  }, [state, router]);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="token" value={token} />
      <Label htmlFor="code">6-digit code</Label>
      <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus className="num text-center text-2xl tracking-[0.4em]" />
      {state && "error" in state && (
        <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <KeyRound />} Open documents
      </Button>
    </form>
  );
}
