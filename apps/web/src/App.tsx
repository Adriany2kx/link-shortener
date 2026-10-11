import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  api,
  analyticsSchema,
  linkSchema,
  linksSchema,
  linkStatus,
  shortUrl,
  type Analytics,
  type Link,
  type LinkPage,
} from "./api";

type View = "home" | "links" | "analytics";
const views: View[] = ["home", "links", "analytics"];
const publicDemo = import.meta.env.VITE_PUBLIC_DEMO === "true";
const titles = { home: "Home", links: "Links", analytics: "Analytics" };
const format = new Intl.NumberFormat("en-GB");
const date = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
const day = (value: Date) => value.toISOString().slice(0, 10);
const today = new Date();
const initialTo = day(
  new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate() + 1,
    ),
  ),
);
const initialFrom = day(
  new Date(new Date(`${initialTo}T00:00:00Z`).getTime() - 30 * 86400000),
);
function currentView(): View {
  if (publicDemo) return "home";
  const value = window.location.hash.slice(1);
  return value === "links" || value === "analytics" ? value : "home";
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Try again.";
}

function Summary({ stats, total }: { stats: Analytics; total: number }) {
  const difference = stats.totals.redirects - stats.previous.redirects;
  return (
    <div className="summary">
      <div>
        <span className="eyebrow">Recorded redirects</span>
        <strong>{format.format(stats.totals.redirects)}</strong>
        <span className="muted">
          {difference > 0 ? "+" : ""}
          {format.format(difference)} versus previous period
        </span>
      </div>
      <div>
        <span className="eyebrow">Saved links</span>
        <strong>{format.format(total)}</strong>
        <span className="muted">Including retained history</span>
      </div>
      <div>
        <span className="eyebrow">Daily browser estimates</span>
        <strong>{format.format(stats.totals.dailyUniqueBrowserSum)}</strong>
        <span className="muted">
          {Math.round(stats.cookieCoverage * 100)}% returning-cookie coverage
        </span>
      </div>
    </div>
  );
}

function Timeline({ stats }: { stats: Analytics }) {
  const rows = stats.timeline;
  const max = Math.max(1, ...rows.map((row) => row.redirects));
  const points = rows
    .map(
      (row, i) =>
        `${30 + (i / Math.max(1, rows.length - 1)) * 660},${170 - (row.redirects / max) * 140}`,
    )
    .join(" ");
  return (
    <section className="panel" aria-labelledby="activity-title">
      <div className="section-heading">
        <div>
          <h2 id="activity-title">Redirect activity</h2>
          <p className="muted">Daily recorded redirects · UTC</p>
        </div>
        <span className="legend">
          <span aria-hidden="true">—</span> Redirects
        </span>
      </div>
      {stats.totals.redirects > 0 ? (
        <>
          <svg
            className="chart"
            viewBox="0 0 720 210"
            role="img"
            aria-labelledby="chart-title"
            aria-describedby="chart-description"
          >
            <title id="chart-title">Daily redirect timeline</title>
            <desc id="chart-description">
              {stats.totals.redirects} recorded redirects in this period. Exact
              daily values are available in the table below.
            </desc>
            {[30, 100, 170].map((y) => (
              <line key={y} x1="30" x2="690" y1={y} y2={y} stroke="#dedede" />
            ))}
            <polyline
              points={points}
              fill="none"
              stroke="#171717"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <text x="30" y="201" fill="#626262" fontSize="13">
              {rows[0]?.day}
            </text>
            <text x="690" y="201" textAnchor="end" fill="#626262" fontSize="13">
              {rows[rows.length - 1]?.day}
            </text>
          </svg>
        </>
      ) : (
        <div className="empty-chart">
          <span className="empty-line" aria-hidden="true" />
          <h3>No redirects in this period</h3>
          <p>Open an active short link, then refresh to see its activity.</p>
        </div>
      )}
      <details>
        <summary>View daily data as a table</summary>
        <div className="table-wrap">
          <table>
            <caption>Daily activity in UTC</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Redirects</th>
                <th scope="col">Daily browser estimate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.day}>
                  <th scope="row">{row.day}</th>
                  <td>{format.format(row.redirects)}</td>
                  <td>{format.format(row.dailyUniqueBrowserSum)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function Breakdown({
  title,
  rows = [],
}: {
  title: string;
  rows?: Array<{ value: string; redirects: number }>;
}) {
  const total = rows.reduce((sum, row) => sum + row.redirects, 0);
  return (
    <section className="breakdown">
      <h2>{title}</h2>
      {rows.length ? (
        <ul>
          {rows.map((row) => (
            <li key={row.value}>
              <div>
                <span>
                  {row.value === "unknown" ? "Unknown / direct" : row.value}
                </span>
                <strong>{format.format(row.redirects)}</strong>
              </div>
              <div className="bar" aria-hidden="true">
                <span
                  style={{
                    width: `${total ? (row.redirects / total) * 100 : 0}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No recorded data for this period.</p>
      )}
    </section>
  );
}

export function App() {
  const [view, setView] = useState<View>(currentView);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [range, setRange] = useState({ from: initialFrom, to: initialTo });
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<{ links: LinkPage; stats: Analytics }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [destination, setDestination] = useState("");
  const [expiry, setExpiry] = useState("");
  const [formError, setFormError] = useState("");
  const [createdLink, setCreatedLink] = useState<Link>();
  const [deleting, setDeleting] = useState<Link>();
  const [selected, setSelected] = useState<Link>();
  const [detail, setDetail] = useState<Analytics>();
  const confirmButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = new URLSearchParams(range).toString();
  const refresh = () => setVersion((value) => value + 1);
  useEffect(() => {
    const changed = () => {
      setView(currentView());
      setSelected(undefined);
      setNotice("");
      requestAnimationFrame(() => heading.current?.focus());
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    if (view === "home") {
      setLoading(false);
      setError("");
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([
      api(`/api/links?offset=${page * 25}&limit=25`, linksSchema, {
        signal: controller.signal,
      }),
      api(`/api/analytics?${query}`, analyticsSchema, {
        signal: controller.signal,
      }),
    ])
      .then(([links, stats]) => {
        if (!controller.signal.aborted) setData({ links, stats });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(message(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, query, version, view]);
  useEffect(() => {
    if (!selected) {
      setDetail(undefined);
      return;
    }
    const controller = new AbortController();
    setDetail(undefined);
    api(`/api/links/${selected.id}/stats?${query}`, analyticsSchema, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(message(err));
      });
    return () => controller.abort();
  }, [selected, query, version]);
  useEffect(() => {
    if (deleting && !dialog.current?.open) {
      dialog.current?.showModal();
      cancel.current?.focus();
    } else if (!deleting) dialog.current?.close();
  }, [deleting]);
  useEffect(() => {
    document.title =
      view === "home" ? "Shortener" : `${titles[view]} — Shortener`;
  }, [view]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    setNotice("");
    try {
      const url = new URL(destination);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        /[\u0000-\u001f\u007f]/.test(destination)
      )
        throw new Error("Enter an HTTP or HTTPS URL without credentials.");
      if (expiry && new Date(expiry).getTime() <= Date.now())
        throw new Error("Choose an expiration in the future.");
      setBusy(true);
      const link = await api("/api/links", linkSchema, {
        method: "POST",
        body: JSON.stringify({
          originalUrl: destination,
          ...(expiry ? { expiresAt: new Date(expiry).toISOString() } : {}),
        }),
      });
      setCreatedLink(link);
      setDestination("");
      setExpiry("");
      setPage(0);
      setNotice("Link created. It is ready to copy and share.");
      refresh();
    } catch (err) {
      setFormError(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function copy(link: Link) {
    try {
      await navigator.clipboard.writeText(shortUrl(link));
      setNotice("Copied short link to clipboard.");
    } catch {
      setError(
        "Clipboard access failed. Select the short link text and copy it manually.",
      );
    }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/links/${deleting.id}`, z.null(), { method: "DELETE" });
      if (createdLink?.id === deleting.id) setCreatedLink(undefined);
      setDeleting(undefined);
      setNotice("Link deleted. Its history is preserved.");
      refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const days = (new Date(to).getTime() - new Date(from).getTime()) / 86400000;
    if (!from || !to || days <= 0 || days > 366) {
      setError(
        "Choose an end date after the start, covering at most 366 days.",
      );
      return;
    }
    setError("");
    setRange({ from, to });
  }
  async function exportCsv() {
    try {
      const response = await fetch(`/api/analytics/export?${query}`);
      if (!response.ok) throw new Error("CSV export failed. Try again.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "redirect-analytics.csv";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("CSV export downloaded.");
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <div className="app">
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="site-header">
        <a className="site-name" href="#home">
          Shortener
        </a>
        <nav aria-label="Main navigation">
          {views.filter((item) => !publicDemo || item === "home").map((item) => (
            <a
              key={item}
              href={`#${item}`}
              aria-current={view === item ? "page" : undefined}
            >
              {titles[item]}
            </a>
          ))}
        </nav>
      </header>
      <main
        id="main"
        className={view === "home" ? "landing" : undefined}
        tabIndex={-1}
      >
        <header className="page-header">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              {view === "home" ? "Shorten a link" : titles[view]}
            </h1>
            <p className="subtitle">
              {view === "home"
                ? publicDemo ? "Try an HTTPS link from example.org, example.com, github.com, en.wikipedia.org or docs.aws.amazon.com. Links expire within 24 hours." : "Paste a URL to create a short link."
                : view === "links"
                  ? "Manage your saved links."
                  : "Redirect activity and link statistics."}
            </p>
          </div>
          {view !== "home" && (
            <button className="secondary" onClick={refresh} disabled={loading}>
              Refresh
            </button>
          )}
        </header>
        <p className="notice" role="status" aria-live="polite">
          {notice}
        </p>
        {error && (
          <div className="error" role="alert">
            <p>{error}</p>
            <button className="secondary" onClick={refresh}>
              Retry
            </button>
          </div>
        )}
        {view === "analytics" && (
          <form className="date-form" onSubmit={applyDates}>
            <div>
              <label htmlFor="from">From (UTC)</label>
              <input
                id="from"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="to">To (UTC, exclusive)</label>
              <input
                id="to"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                required
              />
            </div>
            <button className="secondary" type="submit">
              Apply dates
            </button>
            <button
              className="text-button"
              type="button"
              onClick={exportCsv}
              disabled={!data || loading}
            >
              Export CSV <span aria-hidden="true">↓</span>
            </button>
          </form>
        )}
        {loading && (
          <p className="loading" aria-live="polite">
            Loading workspace…
          </p>
        )}
        {view !== "analytics" && (
          <section className="create-section" aria-labelledby="create-title">
            <div>
              <h2
                id="create-title"
                className={view === "home" ? "sr-only" : undefined}
              >
                Create a link
              </h2>
            </div>
            <form onSubmit={create} className="create-form">
              <div className="url-field">
                <label htmlFor="destination">Destination URL</label>
                <input
                  id="destination"
                  type="url"
                  required
                  maxLength={2048}
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  placeholder="https://example.com/your-page"
                  aria-describedby="url-help form-error"
                  aria-invalid={!!formError}
                />
                <span id="url-help" className="field-help">
                  {publicDemo ? "HTTPS only. The destination stays fixed after creation." : "HTTP or HTTPS. The destination stays fixed after creation."}
                </span>
              </div>

              <button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create link"}
              </button>
              <details className="expiration-options">
                <summary>Set an expiration (optional)</summary>
                <label htmlFor="expiry">
                  Expiration <span className="muted">(optional)</span>
                </label>
                <input
                  id="expiry"
                  type="datetime-local"
                  value={expiry}
                  onChange={(event) => setExpiry(event.target.value)}
                />
                <span className="field-help">
                  {publicDemo ? "Choose a time within 24 hours. Your local time; stored in UTC." : "Your local time; stored in UTC."}
                </span>
              </details>
              {formError && (
                <p className="form-error" id="form-error" role="alert">
                  {formError}
                </p>
              )}
            </form>
          </section>
        )}
        {view === "home" && createdLink && (
          <section
            className="created-result"
            key={createdLink.id}
            aria-labelledby="result-title"
          >
            <h2 id="result-title">Your short link</h2>
            <div className="result-actions">
              <a
                href={`/r/${createdLink.slug}`}
                target="_blank"
                rel="noreferrer"
              >
                {shortUrl(createdLink)}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <button
                onClick={() => void copy(createdLink)}
                aria-label={`Copy short link ${createdLink.slug}`}
              >
                Copy link
              </button>
            </div>
            {!publicDemo && <a className="manage-link" href="#links">
              View saved links
            </a>}
          </section>
        )}
        {data && !loading && !error && (
          <>
            {view === "analytics" && (
              <Summary stats={data.stats} total={data.links.total} />
            )}
            {view === "analytics" && <Timeline stats={data.stats} />}
            {view === "analytics" && (
              <section className="panel">
                <div className="section-heading">
                  <h2>Top links</h2>
                </div>
                {data.stats.topLinks.length ? (
                  <ol className="top-links">
                    {data.stats.topLinks.map((item, i) => (
                      <li key={item.linkId}>
                        <span className="rank">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate">
                          {data.links.links.find(
                            (link) => link.id === item.linkId,
                          )?.originalUrl ?? `Link ${item.linkId}`}
                        </span>
                        <strong>
                          {format.format(item.redirects)}{" "}
                          <span className="muted">
                            {item.redirects === 1 ? "redirect" : "redirects"}
                          </span>
                        </strong>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="empty">
                    <h3>No activity yet</h3>
                    <p>
                      Once your links receive redirects, the most active ones
                      appear here.
                    </p>
                    <a href="#links">Create a link</a>
                  </div>
                )}
              </section>
            )}
            {view === "links" && (
              <section className="panel">
                <div className="section-heading">
                  <h2>
                    Your links <span className="count">{data.links.total}</span>
                  </h2>
                  <p className="muted">History stays with you.</p>
                </div>
                {data.links.links.length ? (
                  <>
                    <div className="table-wrap">
                      <table className="links-table">
                        <caption className="sr-only">
                          Saved links and available actions
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Destination / short link</th>
                            <th scope="col">Status</th>
                            <th scope="col">Created / expires</th>
                            <th scope="col">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.links.links.map((link) => (
                            <tr key={link.id}>
                              <td>
                                <span className="destination-text">
                                  {link.originalUrl}
                                </span>
                                {linkStatus(link) === "Active" ? (
                                  <a
                                    href={`/r/${link.slug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {shortUrl(link)}{" "}
                                    <span className="sr-only">
                                      (opens in a new tab)
                                    </span>
                                  </a>
                                ) : (
                                  <span className="muted short-text">
                                    {shortUrl(link)}
                                  </span>
                                )}
                              </td>
                              <td>
                                <span
                                  className={`status status-${linkStatus(link).toLowerCase()}`}
                                >
                                  {linkStatus(link)}
                                </span>
                              </td>
                              <td>
                                <span>{date(link.createdAt)}</span>
                                <span className="field-help">
                                  {link.expiresAt
                                    ? `Expires ${date(link.expiresAt)}`
                                    : "No expiration"}
                                </span>
                              </td>
                              <td>
                                <div className="row-actions">
                                  <button
                                    className="text-button"
                                    aria-label={`Copy short link ${link.slug}`}
                                    onClick={() => void copy(link)}
                                    disabled={linkStatus(link) !== "Active"}
                                  >
                                    Copy
                                  </button>
                                  <button
                                    className="text-button"
                                    aria-label={`View statistics for ${link.slug}`}
                                    onClick={() => setSelected(link)}
                                  >
                                    Stats
                                  </button>
                                  <button
                                    className="text-button"
                                    aria-label={`Delete link ${link.slug}`}
                                    onClick={() => setDeleting(link)}
                                    disabled={!!link.deletedAt}
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="pagination">
                      <span className="muted">
                        {page * 25 + 1}–
                        {Math.min((page + 1) * 25, data.links.total)} of{" "}
                        {data.links.total}
                      </span>
                      <button
                        className="secondary"
                        disabled={page === 0}
                        onClick={() => setPage((value) => value - 1)}
                      >
                        Previous
                      </button>
                      <button
                        className="secondary"
                        disabled={(page + 1) * 25 >= data.links.total}
                        onClick={() => setPage((value) => value + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="empty">
                    <h3>No links yet</h3>
                    <p>Create your first short link using the form above.</p>
                  </div>
                )}
                {selected && (
                  <section
                    className="link-detail"
                    aria-labelledby="link-detail-title"
                  >
                    <div className="section-heading">
                      <h3 id="link-detail-title">
                        Statistics · {selected.slug}
                      </h3>
                      <button
                        className="text-button"
                        onClick={() => setSelected(undefined)}
                      >
                        Close statistics
                      </button>
                    </div>
                    <p className="muted">
                      {range.from} to {range.to} (exclusive), UTC
                    </p>
                    {detail ? (
                      <>
                        <p>
                          <strong>
                            {format.format(detail.totals.redirects)}
                          </strong>{" "}
                          recorded redirects ·{" "}
                          <strong>
                            {format.format(detail.totals.dailyUniqueBrowserSum)}
                          </strong>{" "}
                          daily browser estimates
                        </p>
                        <Timeline stats={detail} />
                      </>
                    ) : (
                      <p>Loading link statistics…</p>
                    )}
                  </section>
                )}
              </section>
            )}
            {view === "analytics" && (
              <div className="breakdowns">
                <Breakdown
                  title="Countries"
                  rows={data.stats.breakdowns.country}
                />
                <Breakdown
                  title="Devices"
                  rows={data.stats.breakdowns.device}
                />
                <Breakdown
                  title="Browsers"
                  rows={data.stats.breakdowns.browser}
                />
                <Breakdown
                  title="Referrers"
                  rows={data.stats.breakdowns.referrer}
                />
              </div>
            )}
            {view === "analytics" && (
              <details className="data-note">
                <summary>How counts work</summary>
                <p>
                  Redirects count issued responses, not arrivals at the
                  destination. Browser estimates are summed per link and UTC
                  day; they do not represent distinct people across the whole
                  period. Recording is best effort and may briefly lag behind a
                  redirect.
                </p>
              </details>
            )}
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          if (event.shiftKey && document.activeElement === cancel.current) {
            event.preventDefault();
            confirmButton.current?.focus();
          } else if (
            !event.shiftKey &&
            document.activeElement === confirmButton.current
          ) {
            event.preventDefault();
            cancel.current?.focus();
          }
        }}
        onCancel={() => setDeleting(undefined)}
        aria-labelledby="delete-title"
        aria-describedby="delete-description"
      >
        <h2 id="delete-title">Delete this link?</h2>
        <p id="delete-description">
          The short link will stop redirecting. Its analytics and history will
          remain.
        </p>
        <p className="dialog-url">{deleting?.originalUrl}</p>
        {error && <p role="alert">{error}</p>}
        <div className="dialog-actions">
          <button
            ref={cancel}
            className="secondary"
            onClick={() => setDeleting(undefined)}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            ref={confirmButton}
            onClick={() => void remove()}
            disabled={busy}
          >
            {busy ? "Deleting…" : "Delete link"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
