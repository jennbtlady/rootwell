"use client";

import { useState, type ChangeEvent } from "react";
import { BRANDING_IMAGE_MAX_BYTES, BRANDING_IMAGE_TYPES } from "@maple/core";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import { brandingImageUrl } from "@/lib/brand";
import { Button, FormField, Input, useToast } from "@/components/ui";

/**
 * A wide header photo for a public campaign or event page, uploaded into the organization's
 * own public image folder. Owners and admins with two-step sign-in (the storage rules).
 */
export function HeaderImageUpload({ orgId, value, onChange, disabled }: { orgId: string; value: string | null; onChange: (path: string | null) => void; disabled?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!(BRANDING_IMAGE_TYPES as readonly string[]).includes(file.type)) return toast({ type: "error", title: "Not uploaded", description: "Use a PNG, JPEG or WebP photo." });
    if (file.size > BRANDING_IMAGE_MAX_BYTES) return toast({ type: "error", title: "Not uploaded", description: "Use a photo under 2 MB." });
    setBusy(true);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${orgId}/header-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const { error } = await createSupabaseBrowser().storage.from("branding").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setBusy(false);
    if (error) return toast({ type: "error", title: "Not uploaded", description: "The photo did not upload. Check you are signed in with two-step sign-in, then try again." });
    onChange(path);
  }
  const url = brandingImageUrl(value);
  return (
    <FormField id="header-image" label="Header photo" optional help="A wide photo across the top of the page. PNG, JPEG or WebP, under 2 MB.">
      {(f) => (
        <div className="flex flex-col gap-2">
          {url && (
            // eslint-disable-next-line @next/next/no-img-element -- an organization's own upload
            <img src={url} alt="The page's header photo" className="aspect-[3/1] w-full max-w-md rounded-30 object-cover" />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Input {...f} type="file" accept={BRANDING_IMAGE_TYPES.join(",")} onChange={upload} disabled={busy || disabled} />
            {value && (
              <Button type="button" variant="secondary" size="small" onClick={() => onChange(null)} disabled={disabled}>
                Remove photo
              </Button>
            )}
          </div>
        </div>
      )}
    </FormField>
  );
}
