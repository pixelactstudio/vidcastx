import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { AccessLevel, ResourceAccess } from "#app/features/developers/utils/api-key-access";
import { ACCESS_LEVELS, API_KEY_RESOURCES } from "#app/features/developers/utils/api-key-access";

interface AccessFieldsProps {
  value: ResourceAccess;
  onChange: (value: ResourceAccess) => void;
}

/** A new key's access: one None, Read or Write choice per resource. */
export function AccessSegments({ value, onChange }: AccessFieldsProps) {
  return (
    <ul className="divide-y rounded-lg border">
      {API_KEY_RESOURCES.map((resource) => (
        <li key={resource.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{resource.label}</span>
            <span className="text-muted-foreground text-sm">{resource.description}</span>
          </div>
          <SegmentedControl<AccessLevel>
            aria-label={resource.label}
            size="sm"
            value={value[resource.id]}
            options={ACCESS_LEVELS}
            onValueChange={(level) => {
              onChange({ ...value, [resource.id]: level });
            }}
          />
        </li>
      ))}
    </ul>
  );
}

/** An existing key's access as a Read and Write grid; writing includes reading. */
export function AccessTable({ value, onChange }: AccessFieldsProps) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Resource</TableHead>
            <TableHead className="w-16">Read</TableHead>
            <TableHead className="w-16">Write</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {API_KEY_RESOURCES.map((resource) => (
            <TableRow key={resource.id}>
              <TableCell title={resource.description}>{resource.label}</TableCell>
              <TableCell>
                <Checkbox
                  aria-label={`${resource.label}: read`}
                  checked={value[resource.id] !== "none"}
                  onCheckedChange={(checked) => {
                    onChange({ ...value, [resource.id]: checked ? "read" : "none" });
                  }}
                />
              </TableCell>
              <TableCell>
                <Checkbox
                  aria-label={`${resource.label}: write`}
                  checked={value[resource.id] === "write"}
                  onCheckedChange={(checked) => {
                    onChange({ ...value, [resource.id]: checked ? "write" : "read" });
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
