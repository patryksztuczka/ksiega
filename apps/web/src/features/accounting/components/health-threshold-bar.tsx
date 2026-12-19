const SECOND_BRACKET_GROSZE = 6_000_000;

const THIRD_BRACKET_GROSZE = 30_000_000;

const share = (value: number): string => `${String(Math.max(0, Math.min(1, value)) * 100)}%`;

export const HealthThresholdBar = ({ revenueGrosze }: { readonly revenueGrosze: number }) => (
  <div className="grid gap-2">
    <div aria-hidden="true" className="flex gap-1">
      <div className="h-2.5 basis-1/5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-brand transition-[width]"
          style={{ width: share(revenueGrosze / SECOND_BRACKET_GROSZE) }}
        />
      </div>
      <div className="h-2.5 basis-4/5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-brand transition-[width]"
          style={{
            width: share(
              (revenueGrosze - SECOND_BRACKET_GROSZE) /
                (THIRD_BRACKET_GROSZE - SECOND_BRACKET_GROSZE),
            ),
          }}
        />
      </div>
    </div>
    <div aria-hidden="true" className="figure flex text-xs text-muted-foreground">
      <span className="basis-1/5">0 zł</span>
      <span className="flex-1">60 000 zł</span>
      <span>300 000 zł</span>
    </div>
  </div>
);
