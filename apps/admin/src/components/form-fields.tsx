"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { CancelButton } from "@/components/FormDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// Shared admin form building blocks on top of components/ui, so every form labels, hints and marks required fields the same way.

type FieldShellProps = {
  label: ReactNode;
  name: string;
  required?: boolean;
  hint?: ReactNode;
  // Shown under the field as soon as the field knows its value is wrong, so the mistake is caught before saving.
  error?: string;
  className?: string;
  children: ReactNode;
};

function FieldShell({ label, name, required, hint, error, className, children }: FieldShellProps) {
  return (
    <Field className={className} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={name}>
        {label}
        {required && <span className="text-destructive">*</span>}
      </FieldLabel>
      {children}
      {error ? <FieldError id={`${name}-error`}>{error}</FieldError> : hint && <FieldDescription id={`${name}-hint`}>{hint}</FieldDescription>}
    </Field>
  );
}

type TextFieldProps = Omit<ComponentProps<typeof Input>, "name" | "defaultValue"> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  error?: string;
  defaultValue?: string | number | null;
};

export function TextField({ label, name, hint, error, required, defaultValue, className, ...props }: TextFieldProps) {
  return (
    <FieldShell label={label} name={name} required={required} hint={hint} error={error} className={className}>
      <Input
        id={name}
        name={name}
        required={required}
        defaultValue={props.value === undefined ? (defaultValue ?? "") : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : hint ? `${name}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  );
}

// A password box with an eye button that shows or hides what was typed, so a long password can be checked before submitting.
export function PasswordField({ label, name, hint, error, required, defaultValue, className, ...props }: Omit<TextFieldProps, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <FieldShell label={label} name={name} required={required} hint={hint} error={error} className={className}>
      <div className="relative">
        <Input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          required={required}
          defaultValue={props.value === undefined ? (defaultValue ?? "") : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${name}-error` : hint ? `${name}-hint` : undefined}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="pr-11"
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={name}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
        >
          {visible ? <EyeOffIcon className="size-4" aria-hidden="true" /> : <EyeIcon className="size-4" aria-hidden="true" />}
        </button>
      </div>
    </FieldShell>
  );
}

type TextareaFieldProps = Omit<ComponentProps<typeof Textarea>, "name" | "defaultValue"> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
  defaultValue?: string | null;
};

export function TextareaField({ label, name, hint, required, defaultValue, className, ...props }: TextareaFieldProps) {
  return (
    <FieldShell label={label} name={name} required={required} hint={hint} className={className}>
      <Textarea
        id={name}
        name={name}
        required={required}
        defaultValue={defaultValue ?? ""}
        aria-describedby={hint ? `${name}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  );
}

type SelectFieldProps = Omit<ComponentProps<typeof NativeSelect>, "name"> & {
  label: ReactNode;
  name: string;
  hint?: ReactNode;
};

export function SelectField({ label, name, hint, required, className, children, ...props }: SelectFieldProps) {
  return (
    <FieldShell label={label} name={name} required={required} hint={hint} className={className}>
      <NativeSelect id={name} name={name} required={required} aria-describedby={hint ? `${name}-hint` : undefined} {...props}>
        {children}
      </NativeSelect>
    </FieldShell>
  );
}

// A titled group of fields, separated from what comes before it by a rule.
export function FormSection({ title, className, children }: { title: ReactNode; className?: string; children: ReactNode }) {
  return (
    <FieldSet className={cn("pt-4 border-t", className)}>
      <FieldLegend className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</FieldLegend>
      {children}
    </FieldSet>
  );
}

// A titled card panel for long forms split into separate blocks.
export function FormCard({ title, description, children }: { title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-bold uppercase tracking-wider text-matte-black">{title}</CardTitle>
        {description && <CardDescription className="text-xs">{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function FormError({ error, className }: { error: string | null; className?: string }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" className={className}>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

type FormActionsProps = {
  submitLabel: ReactNode;
  pendingLabel?: ReactNode;
  isPending: boolean;
  cancelUrl?: string;
};

export function FormActions({ submitLabel, pendingLabel = "Saving…", isPending, cancelUrl }: FormActionsProps) {
  return (
    <div className="flex gap-3 pt-2">
      <Button type="submit" disabled={isPending} className="flex-1">
        {isPending ? pendingLabel : submitLabel}
      </Button>
      <CancelButton cancelUrl={cancelUrl} />
    </div>
  );
}
