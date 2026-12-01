"use client";

import type { ApplicationStatus } from "@portfolio/core";
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Input,
  Panel,
  Textarea,
  useToast,
} from "@portfolio/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  createCompanyAction,
  createContactAction,
  restoreCompanyAction,
  restoreContactAction,
  softDeleteCompanyAction,
  softDeleteContactAction,
  updateCompanyAction,
} from "@/actions/hub-actions";
import { StatusBadge } from "./badges";
import { useHubUI } from "./hub-context";

export interface CompanyWithStatsItem {
  id: number;
  name: string;
  aliases: string[];
  website: string | null;
  notes: string | null;
  applicationCount: number;
  applications: {
    id: number;
    position: string;
    date: string;
    status: ApplicationStatus;
  }[];
  contacts: {
    id: number;
    name: string;
    role: string | null;
    email: string | null;
    phone: string | null;
    notes: string | null;
  }[];
}

export function CompaniesView({
  companies,
}: {
  companies: CompanyWithStatsItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { dict } = useHubUI();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] =
    useState<CompanyWithStatsItem | null>(null);
  const [coName, setCoName] = useState("");
  const [coAliases, setCoAliases] = useState("");
  const [coWebsite, setCoWebsite] = useState("");
  const [coNotes, setCoNotes] = useState("");

  const [contactForCompanyId, setContactForCompanyId] = useState<number | null>(
    null,
  );
  const [ctName, setCtName] = useState("");
  const [ctRole, setCtRole] = useState("");
  const [ctEmail, setCtEmail] = useState("");
  const [ctPhone, setCtPhone] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.aliases.some((a) => a.toLowerCase().includes(q)) ||
        c.contacts.some(
          (ct) =>
            ct.name.toLowerCase().includes(q) ||
            (ct.email ?? "").toLowerCase().includes(q),
        ),
    );
  }, [companies, query]);

  function openNewCompany() {
    setEditingCompany(null);
    setCoName("");
    setCoAliases("");
    setCoWebsite("");
    setCoNotes("");
    setCompanyModalOpen(true);
  }

  function openEditCompany(company: CompanyWithStatsItem) {
    setEditingCompany(company);
    setCoName(company.name);
    setCoAliases(company.aliases.join(", "));
    setCoWebsite(company.website ?? "");
    setCoNotes(company.notes ?? "");
    setCompanyModalOpen(true);
  }

  function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!coName.trim()) return;
    const aliases = coAliases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    startTransition(async () => {
      const res = editingCompany
        ? await updateCompanyAction(editingCompany.id, {
            name: coName.trim(),
            aliases,
            website: coWebsite.trim() || undefined,
            notes: coNotes.trim() || undefined,
          })
        : await createCompanyAction({
            name: coName.trim(),
            aliases,
            website: coWebsite.trim() || undefined,
            notes: coNotes.trim() || undefined,
          });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setCompanyModalOpen(false);
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleDeleteCompany(id: number) {
    startTransition(async () => {
      const res = await softDeleteCompanyAction(id);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreCompanyAction(id);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  function handleCreateContact(e: React.FormEvent) {
    e.preventDefault();
    if (!ctName.trim() || !contactForCompanyId) return;
    startTransition(async () => {
      const res = await createContactAction({
        companyId: contactForCompanyId,
        name: ctName.trim(),
        role: ctRole.trim() || undefined,
        email: ctEmail.trim() || undefined,
        phone: ctPhone.trim() || undefined,
      });
      if (!res.ok) {
        toast.push({
          message: `${dict.common.errorPrefix} ${res.error}`,
          tone: "danger",
        });
        return;
      }
      setContactForCompanyId(null);
      setCtName("");
      setCtRole("");
      setCtEmail("");
      setCtPhone("");
      toast.push({ message: dict.common.saved, tone: "success" });
      router.refresh();
    });
  }

  function handleDeleteContact(contactId: number) {
    startTransition(async () => {
      const res = await softDeleteContactAction(contactId);
      if (!res.ok) return;
      toast.push({
        message: dict.common.deletedUndo,
        action: {
          label: dict.common.undo,
          onClick: async () => {
            await restoreContactAction(contactId);
            toast.push({ message: dict.common.restored, tone: "success" });
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            {dict.companies.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dict.companies.subtitle}
          </p>
        </div>
        <Button size="sm" onClick={openNewCompany}>
          + {dict.companies.newCompany}
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <Input
          data-hub-search="true"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={dict.common.search}
          className="max-w-xs"
        />
        <Badge tone="neutral">{filtered.length}</Badge>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={dict.companies.emptyTitle}
          action={
            <Button size="sm" onClick={openNewCompany}>
              + {dict.companies.newCompany}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((co) => (
            <Panel key={co.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold">
                      {co.name}
                    </h2>
                    <Badge tone="neutral">
                      {co.applicationCount} {dict.companies.applicationsCount}
                    </Badge>
                    {co.applicationCount > 1 && (
                      <Badge tone="warning">{dict.companies.repeatBadge}</Badge>
                    )}
                  </div>
                  {co.aliases.length > 0 && (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {dict.companies.aliasesLabel}: {co.aliases.join(", ")}
                    </div>
                  )}
                  {co.website && (
                    <a
                      href={co.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-accent hover:underline"
                    >
                      {co.website}
                    </a>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openEditCompany(co)}
                  >
                    {dict.common.edit}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDeleteCompany(co.id)}
                  >
                    {dict.common.delete}
                  </Button>
                </div>
              </div>

              {co.applications.length > 0 && (
                <div className="space-y-1">
                  {co.applications.map((app) => (
                    <div
                      key={app.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-surface/60 px-2.5 py-1.5 text-xs"
                    >
                      <Link
                        href={`/applications/${app.id}`}
                        className="truncate font-semi hover:text-accent hover:underline"
                      >
                        {app.position || app.date} ({app.date})
                      </Link>
                      <StatusBadge status={app.status} dict={dict} />
                    </div>
                  ))}
                </div>
              )}

              <div className="border-t border-border pt-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-semi text-muted-foreground">
                    {dict.companies.contactsTitle} ({co.contacts.length})
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setContactForCompanyId(co.id);
                      setCtName("");
                      setCtRole("");
                      setCtEmail("");
                      setCtPhone("");
                    }}
                  >
                    + {dict.companies.newContact}
                  </Button>
                </div>
                {co.contacts.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {co.contacts.map((ct) => (
                      <li
                        key={ct.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-semi">{ct.name}</span>
                          {ct.role && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {ct.role}
                            </span>
                          )}
                          {ct.email && (
                            <span className="text-muted-foreground">
                              {" "}
                              · {ct.email}
                            </span>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteContact(ct.id)}
                        >
                          ×
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}

      {/* Company Dialog */}
      <Dialog
        open={companyModalOpen}
        onClose={() => setCompanyModalOpen(false)}
        title={editingCompany ? dict.common.edit : dict.companies.newCompany}
      >
        <form onSubmit={handleSaveCompany} className="space-y-3">
          <div>
            <label
              htmlFor="co-name"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.company} *
            </label>
            <Input
              id="co-name"
              required
              value={coName}
              onChange={(e) => setCoName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="co-aliases"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.companies.aliasesLabel}
            </label>
            <Input
              id="co-aliases"
              value={coAliases}
              onChange={(e) => setCoAliases(e.target.value)}
              placeholder="Alias 1, Alias 2"
            />
          </div>
          <div>
            <label
              htmlFor="co-website"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.companies.websiteLabel}
            </label>
            <Input
              id="co-website"
              value={coWebsite}
              onChange={(e) => setCoWebsite(e.target.value)}
              placeholder="https://..."
            />
          </div>
          <div>
            <label
              htmlFor="co-notes"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.notes}
            </label>
            <Textarea
              id="co-notes"
              value={coNotes}
              onChange={(e) => setCoNotes(e.target.value)}
              className="min-h-16"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCompanyModalOpen(false)}
            >
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={isPending}>
              {dict.common.save}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Contact Dialog */}
      <Dialog
        open={contactForCompanyId !== null}
        onClose={() => setContactForCompanyId(null)}
        title={dict.companies.newContact}
      >
        <form onSubmit={handleCreateContact} className="space-y-3">
          <div>
            <label
              htmlFor="ct-name"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.common.contact} *
            </label>
            <Input
              id="ct-name"
              required
              value={ctName}
              onChange={(e) => setCtName(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="ct-role"
              className="mb-1 block text-xs font-semi text-muted-foreground"
            >
              {dict.companies.contactRole}
            </label>
            <Input
              id="ct-role"
              value={ctRole}
              onChange={(e) => setCtRole(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ct-email"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.companies.contactEmail}
              </label>
              <Input
                id="ct-email"
                type="email"
                value={ctEmail}
                onChange={(e) => setCtEmail(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="ct-phone"
                className="mb-1 block text-xs font-semi text-muted-foreground"
              >
                {dict.companies.contactPhone}
              </label>
              <Input
                id="ct-phone"
                value={ctPhone}
                onChange={(e) => setCtPhone(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setContactForCompanyId(null)}
            >
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={isPending}>
              {dict.common.create}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
