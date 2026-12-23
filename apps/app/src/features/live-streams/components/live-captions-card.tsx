import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Label } from "@vidcastx/ui/components/label";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { LiveStream } from "#app/features/live-streams/api/live-stream-queries";
import { useUpdateLiveStream } from "#app/features/live-streams/api/live-stream-mutations";
import { CAPTION_LANGUAGES } from "#app/features/live-streams/validator/live-stream-schema";
import { useCanManage } from "#app/features/organizations";

/** Live captions on or off, and the spoken language, without opening the settings. */
export function LiveCaptionsCard({ stream }: { stream: LiveStream }) {
  const canManage = useCanManage();
  const update = useUpdateLiveStream(stream.id);
  const blocked = stream.latency === "low" && !stream.liveCaptions;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Live captions</CardTitle>
        <CardDescription>
          {blocked
            ? "Needs standard latency: captions trail live by a few seconds."
            : "Caption the stream as it happens. Changes apply from the next session."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Switch
            id="live-captions-quick"
            checked={stream.liveCaptions}
            disabled={!canManage || blocked || update.isPending}
            onCheckedChange={(checked) => {
              update.mutate({ liveCaptions: checked });
            }}
          />
          <Label htmlFor="live-captions-quick">{stream.liveCaptions ? "Captions on" : "Captions off"}</Label>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="live-captions-quick-language">Caption language</Label>
          <NativeSelect
            id="live-captions-quick-language"
            className="w-full"
            value={stream.liveCaptionsLanguage}
            disabled={!canManage || !stream.liveCaptions || update.isPending}
            onChange={(event) => {
              update.mutate({ liveCaptionsLanguage: event.target.value });
            }}
          >
            {CAPTION_LANGUAGES.map((language) => (
              <NativeSelectOption key={language.code} value={language.code}>
                {language.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </CardContent>
    </Card>
  );
}
