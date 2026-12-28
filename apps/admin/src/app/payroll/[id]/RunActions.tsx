"use client";

import { toast } from "sonner";
import { Trash2Icon } from "lucide-react";
import { useConfirm } from "@/components/ConfirmProvider";
import { FormError } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { useActionRunner } from "@/hooks/use-action";
import type { Action } from "@/lib/actions";
import type { PayrollRunStatus } from "@/lib/supabase/types";

export default function RunActions({
  runId,
  status,
  canWrite,
  canDeleteAny = false,
  markPaid,
  regenerate,
  remove,
}: {
  runId: string;
  status: PayrollRunStatus;
  canWrite: boolean;
  // Owners can delete an approved or paid run too.
  canDeleteAny?: boolean;
  markPaid: Action;
  regenerate: Action;
  remove: Action;
}) {
  const { run: runAction, isPending, error } = useActionRunner();
  const confirm = useConfirm();

  if (!canWrite) return null;

  function run(action: Action, done: string) {
    const formData = new FormData();
    formData.set("run_id", runId);
    runAction(action, formData).then((result) => {
      if (result.ok) toast.success(done);
    });
  }

  async function onMarkPaid() {
    const ok = await confirm({
      tone: "neutral",
      title: "Mark this run as paid?",
      description: "Record this only once the salaries have actually been transferred. It cannot be undone.",
      confirmLabel: "Mark as paid",
    });
    if (ok) run(markPaid, "Payroll marked as paid");
  }

  async function onDelete() {
    const ok = await confirm({
      title: status === "draft" ? "Delete this draft run?" : `Delete this ${status} payroll run?`,
      description:
        status === "draft"
          ? "Everything entered in it is removed. This cannot be undone."
          : "The run and all its payslips are removed from payroll and every report. Only do this if the run was entered by mistake. This cannot be undone.",
      confirmLabel: "Delete run",
      cancelLabel: "Keep it",
    });
    if (ok) run(remove, "Payroll run deleted");
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {/* HR can delete a draft; an owner can delete a run in any status. */}
        {(status === "draft" || canDeleteAny) && (
          <Button type="button" size="lg" variant="destructive" disabled={isPending} onClick={onDelete}>
            <Trash2Icon aria-hidden="true" />
            Delete Run
          </Button>
        )}

        {status === "approved" && (
          <Button type="button" size="lg" variant="brand" disabled={isPending} onClick={onMarkPaid}>
            {isPending ? "Working…" : "Mark as Paid"}
          </Button>
        )}

        {status !== "draft" && (
          <Button type="button" size="lg" variant="outline" disabled={isPending} onClick={() => run(regenerate, "Payslips regenerated")}>
            {isPending ? "Working…" : "Regenerate Payslips"}
          </Button>
        )}
      </div>

      <FormError error={error} className="mt-3" />
    </div>
  );
}
