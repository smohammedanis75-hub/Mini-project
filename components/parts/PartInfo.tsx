"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, ExternalLink, Loader2, Package, ShoppingCart } from "lucide-react";
import { assetFor, pinAnchors } from "@/lib/assets/component-assets";
import { getSpec } from "@/lib/component-registry";

interface LivePart {
  ok: boolean;
  configured?: boolean;
  mpn?: string;
  manufacturer?: string | null;
  description?: string | null;
  availability?: number | null;
  price?: { amount: number; currency: string; quantity: number } | null;
  supplier?: string;
  error?: string;
}

const SUPPORT_LABEL: Record<string, string> = {
  full: "Full electrical model",
  partial: "Partly modelled",
  visual: "Visual and wiring only",
};

const SUPPORT_TONE: Record<string, string> = {
  full: "border-ok/40 bg-ok/10 text-ok",
  partial: "border-warn/40 bg-warn/10 text-warn",
  visual: "border-line bg-panel2 text-muted",
};

export function PartInfo({ specId, compact = false }: { specId: string; compact?: boolean }) {
  const spec = getSpec(specId);
  const asset = assetFor(specId);
  const pins = pinAnchors(specId);
  const [live, setLive] = useState<LivePart | null>(null);
  const [loading, setLoading] = useState(false);

  const check = useCallback(async () => {
    if (!asset.mpn) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/parts?mpn=${encodeURIComponent(asset.mpn)}`);
      setLive((await response.json()) as LivePart);
    } catch {
      setLive({ ok: false, error: "The supplier lookup failed. Use the supplier links." });
    } finally {
      setLoading(false);
    }
  }, [asset.mpn]);

  useEffect(() => {
    setLive(null);
  }, [specId]);

  if (!spec) return null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="section-title">Part information</span>
        <span className="chip mono">{spec.pins.length} pins</span>
      </div>

      <div className="space-y-1 rounded border border-line bg-panel2/40 p-2.5 text-[11px]">
        <Row label="Manufacturer" value={asset.manufacturer} />
        <Row label="Part number" value={asset.mpn ?? "— (generic)"} mono />
        <Row label="Package" value={asset.packageType} />
        <Row
          label="3D model"
          value={asset.model.file ? `GLB · ${asset.model.file}` : "Procedural model"}
        />
      </div>

      <div className={`rounded border p-2 text-[10.5px] leading-snug ${SUPPORT_TONE[asset.support]}`}>
        <div className="font-medium">{SUPPORT_LABEL[asset.support]}</div>
        {asset.supportNote && <div className="mt-0.5 opacity-90">{asset.supportNote}</div>}
      </div>

      {!compact && (
        <details className="rounded border border-line bg-panel2/30 p-2 text-[10.5px]">
          <summary className="cursor-pointer text-rf">
            Pin map ({pins.length} terminal{pins.length === 1 ? "" : "s"})
          </summary>
          <div className="mt-1.5 space-y-0.5">
            {pins.map((pin) => (
              <div key={pin.pinId} className="flex justify-between gap-2">
                <span className="mono text-ink">{pin.pinId}</span>
                <span className="mono text-right text-muted">
                  {pin.offset.map((v) => v.toFixed(2)).join(", ")}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-1.5 leading-snug text-muted">
            The 3D terminal post and the electrical pin read the same offset, so a click always
            selects the pin the solver uses.
          </p>
        </details>
      )}

      <div>
        <span className="section-title">Where to buy</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {asset.suppliers.length === 0 && (
            <p className="text-[10.5px] text-muted">No orderable part number. Check supplier catalogues.</p>
          )}
          {asset.suppliers.map((supplier) => (
            <a
              key={supplier.id}
              href={supplier.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-line bg-panel2/60 px-2 py-1 text-[10.5px] text-ink hover:border-rf/50"
            >
              <ShoppingCart size={11} />
              {supplier.name}
              <ExternalLink size={9} className="text-muted" />
            </a>
          ))}
          {asset.datasheet && (
            <a
              href={asset.datasheet}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-line bg-panel2/60 px-2 py-1 text-[10.5px] text-ink hover:border-rf/50"
            >
              <Package size={11} />
              Datasheets
              <ExternalLink size={9} className="text-muted" />
            </a>
          )}
        </div>
      </div>

      {asset.mpn && (
        <div className="rounded border border-line bg-panel2/40 p-2.5 text-[10.5px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">Live price and stock</span>
            <button className="btn px-2 py-0.5 text-[10px]" onClick={check} disabled={loading}>
              {loading ? <Loader2 size={11} className="animate-spin" /> : <ArrowUpRight size={11} />}
              {loading ? "Checking…" : "Check supplier"}
            </button>
          </div>
          {live && (
            <div className="mt-1.5 leading-snug">
              {live.ok ? (
                <div className="space-y-0.5 text-ink">
                  <div>{live.supplier} · {live.mpn}</div>
                  <div className="text-muted">
                    {live.price
                      ? `${live.price.currency} ${live.price.amount.toFixed(2)} at qty ${live.price.quantity}`
                      : "Price not returned"}
                    {typeof live.availability === "number" ? ` · ${live.availability} in stock` : ""}
                  </div>
                </div>
              ) : (
                <div className="text-muted">
                  {live.error ?? "No live data."}{" "}
                  <span className="text-ink">Check supplier</span> using the links above.
                </div>
              )}
            </div>
          )}
          <p className="mt-1.5 text-[10px] leading-snug text-muted">
            Prices and stock come from the supplier. Ambient Lab does not sell or stock parts.
          </p>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-muted">{label}</span>
      <span className={`min-w-0 truncate text-right text-ink ${mono ? "mono" : ""}`}>{value}</span>
    </div>
  );
}
