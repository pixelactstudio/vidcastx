import { RadioGroup, RadioGroupItem } from "@vidcastx/ui/components/radio-group";

import type { ResourceAccess } from "#app/features/developers/utils/api-key-access";
import { ACCESS_LEVELS, API_KEY_RESOURCES } from "#app/features/developers/utils/api-key-access";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_3rem_3rem_6rem] items-center max-sm:grid-cols-[minmax(0,1fr)_2.75rem_2.75rem_5.5rem]";

/** A key's access as a table: per resource one of None, Read, or Read & write (writing includes reading). */
export function AccessTable({
  value,
  onChange,
}: {
  value: ResourceAccess;
  onChange: (value: ResourceAccess) => void;
}) {
  return (
    <div className="flex flex-col">
      <div aria-hidden className={`${COLUMNS} border-border text-muted-foreground border-b pb-2 text-xs font-medium`}>
        <span>Resource</span>
        {ACCESS_LEVELS.map((level) => (
          <span key={level.value} className="text-center">
            {level.label}
          </span>
        ))}
      </div>
      {API_KEY_RESOURCES.map((resource) => (
        <RadioGroup
          key={resource.id}
          aria-label={resource.label}
          className={`${COLUMNS} border-border gap-0 border-b py-2.5`}
          value={value[resource.id]}
          onValueChange={(next) => {
            const level = ACCESS_LEVELS.find((entry) => entry.value === next);
            if (level) onChange({ ...value, [resource.id]: level.value });
          }}
        >
          <div className="flex min-w-0 flex-col pr-3">
            <span className="text-foreground text-sm font-medium">{resource.label}</span>
            <span className="text-muted-foreground text-sm">{resource.description}</span>
          </div>
          {ACCESS_LEVELS.map((level) => (
            <span key={level.value} className="flex justify-center">
              <RadioGroupItem value={level.value} aria-label={level.label} />
            </span>
          ))}
        </RadioGroup>
      ))}
    </div>
  );
}
