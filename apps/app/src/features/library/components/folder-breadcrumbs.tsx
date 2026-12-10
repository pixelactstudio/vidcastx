import { Fragment } from "react";
import { Link } from "@tanstack/react-router";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@vidcastx/ui/components/breadcrumb";

import type { Breadcrumb as Crumb } from "#app/features/library/types";
import { ROOT_LABEL } from "#app/features/library/utils/browse";

/** Library / Folder / Subfolder. `ancestors` runs from the root down to the current folder. */
export function FolderBreadcrumbs({ ancestors }: { ancestors: Crumb[] }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          {ancestors.length === 0 ? (
            <BreadcrumbPage>{ROOT_LABEL}</BreadcrumbPage>
          ) : (
            <BreadcrumbLink render={<Link to="/library" />}>{ROOT_LABEL}</BreadcrumbLink>
          )}
        </BreadcrumbItem>
        {ancestors.map((crumb, index) => {
          const last = index === ancestors.length - 1;
          // The separator is its own <li>, so it sits beside the item, never inside it.
          return (
            <Fragment key={crumb.id}>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                {last ? (
                  <BreadcrumbPage>{crumb.name}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink render={<Link to="/library" search={{ folder: crumb.id }} />}>
                    {crumb.name}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
