import { Alert, AlertDescription } from "@vidcastx/ui/components/alert";

/** Form-level (non-field) error banner. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
