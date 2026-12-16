import { Spinner } from "#app/components/spinner";

export function PagePending() {
  return (
    <div className="flex flex-1 items-center justify-center p-10">
      <Spinner className="size-6" />
    </div>
  );
}
