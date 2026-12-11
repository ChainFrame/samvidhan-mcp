// One MCP tool per Samvidhan surface. Transport-agnostic: registerTools(server) is called by
// both the stdio and HTTP entrypoints. Every tool is a thin GET over the public /api/v1 contract.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { apiGet, type Query } from './client.js';

const asText = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] });

// Shared pagination inputs.
const limit = z.number().int().min(1).max(500).optional().describe('Max rows (1–500, default 100)');
const offset = z.number().int().min(0).optional().describe('Rows to skip (pagination)');

export function registerTools(server: McpServer): void {
  const tool = (
    name: string,
    description: string,
    inputSchema: z.ZodRawShape,
    run: (args: Record<string, unknown>) => Promise<unknown>,
  ) =>
    server.registerTool(name, { description, inputSchema }, async (args: Record<string, unknown>) => {
      try {
        return asText(await run(args));
      } catch (e) {
        return {
          content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }],
          isError: true,
        };
      }
    });

  // ── Constitution ──────────────────────────────────────────────
  tool('samvidhan_articles_list', 'List every article of the Constitution of India (ref, number, title).', {}, () =>
    apiGet('/articles'),
  );
  tool(
    'samvidhan_article_get',
    'Get one constitutional article with its full version history and the amendment behind each change. `ops[]` are the recorded operations on the article, each with `witness` (AR-4 samvidhan#282): `null`, or an object for an operation of a scanned Act whose text is the OCR read of the Act\'s own scan, with `read`, `editions[]` (the pinned consolidated editions that print the same words under the article) and `before`. The edition witnesses the read. It is never the source of a letter, and it does not show that the edition prints the enacted words. AR-5 (samvidhan#283): `replay` is null or how the held text was read and checked. `basis`: "derived" (the base text is derived backward from the India Code edition of May 2022; a span that no operation touches is not evidence of the 1950 text), "no_footnote" (that edition prints no amendment footnote in the article; this does not state that no Act amended it), "inserted" (the article as the amending Act inserted it) or "consolidated" (the latest version is the text of India Code, May 2022, verbatim, under its amendment footnotes; the record does not show that the logged operations make it. Never call it the current text). `result`: "pass", "pass_explained", "fail" or "blocked"; `operations`, `applied` and `stop` ({operation, reason} or null) give where a replay stopped. `baseline` (India Code) and `witness` (the Legislative Department diglot) give the pinned PDF (title, url, sha256) and its pages. `textDifferences[]` are differences between 2 prints inside the limit (letter case, characters inside 1 word, 1 word or 1 punctuation mark): `kind` "act_print" (the amending Act print against India Code) or "edition" (India Code against the diglot), `scope`, `operation`, and the `first` and `second` passages, each verbatim on its page of its pinned PDF. Neither text is corrected. `textDifferenceTotal` counts the records of all articles. `replayGaps[]` ({kind, reason}) are typed gaps; kind "history_not_held" means that the record does not hold an earlier text of the article. AR-5 part 2: `versions[].validFrom` is null where no source states the date ("date not stated"): never read it as 1950. `versions[].attribution` is null or {act, footnotes[]}: the Act that the India Code footnotes name for a text with no `amendmentActNumber` (`act`: amendmentActNumber or null for another Act or an Order, title, year, numberInYear), with each footnote verbatim ({text, page, source}). An attribution is a footnote statement, not an operation: the record does not show that the logged operations make the text, even where the log holds an operation of that Act on the article. `versions[].validFromSources[]` ({value, text, page, source}) quote the passages that state a date that no operation gives. `historyStates[]` are the earlier states whose text the record does not hold, each with `seq`, `afterVersion`, `beforeVersion`, `begunBy` and `endedBy` (instruments as in `act`; `begunBy` null where the footnotes name none), `validFrom` and `validTo` (only dates that a footnote prints, else null), `missing` (why the text is not held: "act_not_archived", "operation_text_missing", "prior_text_not_quoted" or "base_text_missing") and `evidence` (the footnote of the change that ended the state, verbatim, with its page and source). `historyStateOrder` states the order of `seq`: by the instruments, never by commencement. AR-6 (samvidhan#284): the archive also holds an article that an Act inserted and a later Act omitted, when the record shows no change between the 2 Acts. `inForce` is false for such an article and true for an article in force. `omittedBy` is null for an article in force, else {amendmentActNumber (null when the record does not hold exactly 1 omission by a Constitution Amendment Act), amendmentTitle, date (the date of the omission, equal to `validTo` of the last version), sources[] (the stub that the India Code edition of May 2022 prints in place of the article, verbatim, with page and source)}. Its `replay.basis` is "omitted": the text is the text that the inserting Act quotes, 2 readers find it on its page of the Act print, and the replay ends at the stub of the edition. The title is the heading of the stub. Read `inForce` to tell an omitted article from an article in force. An article whose text the archive does not hold returns 404, also an omitted article whose text the record does not hold. AR-6 (samvidhan#284): each `ops[]` row has `wefSource` and `wefFootnote`, as in samvidhan_operation_ledger: where `effectiveFrom` comes from, and the footnote that gives the date or the basis. A row with `effectiveFrom` null and `wefSource` "not_notified", "yet_to_be_notified" or "retrospective" has no date because the edition states so, and no gap. AR-11 (samvidhan#297): each `ops[]` row also has `wefPassage`, `actDate` and `wefBasis`, as in samvidhan_operation_ledger.',
    { ref: z.string().describe('Article ref, e.g. "art_21" or "art_368"') },
    (a) => apiGet(`/articles/${encodeURIComponent(String(a.ref))}`),
  );

  // ── Amendments ────────────────────────────────────────────────
  tool(
    'samvidhan_amendments_list',
    'List every enacted constitutional amendment Act on record, one row per Act: actNumber, shortTitle, actYear (section 1 of the Act), actDate (the date printed under the long title), commencement (the commencement clause, verbatim), wef (in-force date), changesRecorded, articlesChanged, pm. changesRecorded is false when the changes that the Act makes to the text are not yet recorded: articlesChanged is then a gap, never a statement that the Act changed nothing. changesRecorded is true when the Act made a reconstructed version or has a filled row in the operation ledger (a row that stores the operative text; a typed gap row asserts no text and does not count): articlesChanged counts reconstructed articles only and is 0 for an Act that has filled rows and no version. An Act changes an article when it makes a version of it or when it omits an article that the archive holds and the omission ends the last version. The omission is the record of the omitting Act that the India Code consolidated edition prints, 1 per omitted article, not an omit operation. omittedNotHeld counts the articles that the Act omitted and that the archive holds no text of: they are a gap and are not in articlesChanged (for example the 7th: 19). A field is a primary-source value or null. A null is a marked gap, never a guess. pm and president are Wikipedia values that stay until the government pages are read: they are not primary. movedBy, billNumber, assentDate, lokSabhaDate, rajyaSabhaDate, actYear, actDate and commencement come from the enacted Act (legislative.gov.in) or the Sansad bill register. A value read by OCR only, with no second witness, is null. party, movedByOffice and every vote tally are null for all amendments: no primary source that the archive holds states them. Use samvidhan_amendment_get for the source of each value. AR-6 (samvidhan#284 F2): `governmentId` is the PM tenure that holds `actDate`, the date of the Act. It is never read from the date in force (`wef`). An Act with no `actDate` has `governmentId` null: a gap.',
    {},
    () => apiGet('/amendments'),
  );
  tool(
    'samvidhan_amendment_get',
    'Get one amendment Act on record: the Act facts (amendment.actYear, actDate, commencement and the passage dates), government, originating bill + stages, recorded division (null when no primary source states a tally), and the articles it changed. changesRecorded is false when the changes that the Act makes to the text are not yet recorded: articles is then empty and is not complete, and changesGap gives the gap reason verbatim. changesRecorded is true when the Act made a reconstructed version or has a filled row in the operation ledger (a row that stores the operative text; a typed gap row asserts no text and does not count): articles lists reconstructed articles only and is empty for an Act that has filled rows and no version. An Act changes an article when it makes a version of it or when it omits it: articles[].omitted is true when the Act omitted a held article and the omission ends its last version (for example the 43rd and articles 31D, 32A, 131A, 144A, 226A and 228A). The omission is the record of the omitting Act that the India Code consolidated edition prints, not an omit operation. omittedNotHeld lists the articles that the Act omitted and that the archive holds no text of, as a gap that is not in articles: [{ num, act, title, verb, substitutedBy, wef, section, sources }]. title is the heading that the edition prints, or null when it prints none (238). verb is omitted or substituted (232: substitutedBy is "articles 230 and 231"). sources lists each passage of the edition verbatim as [{ id, title, url, sha256, page, passage }]: page is the PDF page, and the first passage holds the statement. conflicts lists each recorded disagreement between two places in the primary record as [{ field, place, value, other, otherKind, otherUrl }]: value is the public value, other is the value at the other place (for example act_year in the page heading of the Act print). A value is public only when a primary source states it: the enacted Act (legislative.gov.in), the catalog record of the Acts, the India Code consolidated text or the Sansad bill register. citations names the source of each value as [{ field, kind, url, title, evidence }]: field is null for the Act itself, kind is amendment_act_pdf, amendment_catalog (the catalog record of the Acts, legislative.gov.in), consolidated_pdf (a footnote of the India Code consolidated text, indiacode.nic.in) or sansad-bills for a primary source, and evidence is the printed text that states the value. kind wikipedia (on pm and president only) is not a primary source and stays until the government pages are read. changeCounts counts the changes of the Act (samvidhan#285): recorded is the operation rows that store the operative text, withoutText is the operation rows that are typed gaps (the row is held, the text is not), and knownNotRecorded is the changes that a section of the Act or a footnote of the India Code consolidated text names and that no operation row covers. floor is always true: the counts are a floor, a change that a later Act replaced has no footnote, and no count says that the Act is complete. sectionGaps lists the known changes that are not recorded as [{ section, kind, sites, reason }]: section is the section of the Act, sites is the count for that section and kind, and reason is the record verbatim. A section gap is not an operation: it has no op id, no target, no type and no text, so do not report it as a change to a named article. kind directive_not_read: the section changes the Constitution and the archive records no change from it. kind footnote_site_without_operation: the section and the footnotes show more changes than the archive records for the section. kind cited_section_not_split: a footnote names the section and the archive did not find the section in its read of the Act. An Act with no section gap has knownNotRecorded 0 and sectionGaps []: that is no statement that the Act is complete. A null value is a gap. AR-6 (samvidhan#284 F2): `government` is the PM tenure that holds `actDate`, the date of the Act, never the date in force (`wef`). An Act with no `actDate` has no government: null, a gap. RF-18 (samvidhan#288): stages are in the order of their date. The register prints a date for a stage and no time, so it gives no order in a date. Stages of 1 date are in a fixed display order (introduced, passed_lok_sabha, passed_rajya_sabha, referred_to_committee, report_presented, assented, enacted), and each of them has sameDate true. Report a sameDate group as 1 date with 2 or more stages. Do not report it as steps in an order.',
    { actNumber: z.number().int().describe('Amendment act number, e.g. 42') },
    (a) => apiGet(`/amendments/${a.actNumber}`),
  );

  // ── Acts ──────────────────────────────────────────────────────
  tool(
    'samvidhan_acts_list',
    'List recent central Acts (India Code): title, act number, year, commencement date, source URL. Order: the commencement date (newest first), then the year and the Act number (samvidhan#288).',
    {},
    () => apiGet('/acts'),
  );

  // ── Bills ─────────────────────────────────────────────────────
  tool(
    'samvidhan_bills_list',
    'List bills from the Sansad bill register (Lok Sabha and Rajya Sabha), newest first (paginated). All bill types by default. Optional status and type filters. Returns rows + total + status and type facet counts. Each row has the register key (house, billNumber, billYear), billType, and sourceUrl: the register query that returns the bill\'s record. Titles and statuses are as the register prints them. The list also holds the bills whose values come from the amendment record of an enacted Act, which the register does not hold: they have no house and no billYear, and sourceUrl is null. Each row has record, the source of its values: "sansad-register" or "amendment-record" (as samvidhan_bill_get names it). total counts both kinds of row. Each row has kind: "constitution_amendment", "ordinary" or null. For a register row, kind is derived from the name that the register prints and not from the register\'s category (samvidhan#287): a name of the form "The Constitution (... Amendment) Bill" gives "constitution_amendment", and a "Constitution (...) Order (Amendment) Bill" or a "Fifth/Sixth Schedule to the Constitution (Amendment) Bill" gives "ordinary". null means that the kind is not derived: it is a gap, not "ordinary". There is no kind filter. prsUrl is always null: PRS is a cross-check only, never the source of a field. RF-18 (samvidhan#288): the order is the date of introduction (newest first), then the year, the title and the register key (house, billYear, billNumber). No list of this server is in the order of a row id.',
    {
      status: z.string().optional().describe('Filter by the register status, verbatim, e.g. "Assented", "Pending", "Lapsed"'),
      type: z.string().optional().describe('Filter by the register bill type, verbatim: "Government" or "Private Member"'),
      limit,
      offset,
    },
    (a) => apiGet('/bills', a as Query),
  );
  tool(
    'samvidhan_bill_get',
    'Get one bill: the Sansad register fields (house, billNumber, billYear, billType, billCategory, ministry, introducedBy, actNo, actYear, registerStatuses), sourceUrl, record ("sansad-register" or "amendment-record"), gaps (each field the register does not give, with the reason), dated stage timeline, mover, government, resulting amendment/act, recorded division. A null field is a gap, not a value. bill.kind ("constitution_amendment", "ordinary" or null) is derived from the name that the register prints (samvidhan#287). bill.billCategory is the category of the register, verbatim. The two can differ: the register gives the category "Constitutional Amendment Bill" to some bills with another name, and another category to most bills named "The Constitution (... Amendment) Bill". Neither value is corrected. A null kind has a gap of field "kind". actNo and actYear are the register\'s values; resultingAct is set only when the India Code Act agrees on number, year and title. bill.prsUrl is always null. A bill id that the register does not list returns { listed: false, id } and no other field. For a constitution-amendment bill, billNumber is the number that the enacted Act prints, or null. AR-6 (samvidhan#284 F2): the government of a bill is the government of its Act on the date of the Act. It is not the government on the date that the bill was introduced. RF-18 (samvidhan#288): stages are in the order of their date. The register prints a date for a stage and no time, so it gives no order in a date. Stages of 1 date are in a fixed display order (introduced, passed_lok_sabha, passed_rajya_sabha, referred_to_committee, report_presented, assented, enacted), and each of them has sameDate true. Report a sameDate group as 1 date with 2 or more stages. Do not report it as steps in an order. PS-3 (samvidhan#263): texts lists each official text that the register links for the bill: field, label, url (as the register prints it, always the text at Sansad), captured and status (the date and the HTTP status of our request, or null when we did not ask), sha256, bytes and type (pdf or doc; set only for a file we received), failure (http, no-answer, signature or too-large: a request that gave no file, a gap) with detail (the text of the failure, or null), and copyUrl (the path of our copy of the file on the Samvidhan site, or null: null is a normal state).',
    { id: z.number().int().describe('Bill id') },
    (a) => apiGet(`/bills/${a.id}`),
  );

  // ── Sessions ──────────────────────────────────────────────────
  tool(
    'samvidhan_sessions_list',
    'List Lok Sabha + Rajya Sabha sessions, newest first, with sitting-day counts. Sessions that start on 1 date: the House, then the Lok Sabha and the session number (samvidhan#288).',
    {},
    () => apiGet('/sessions'),
  );

  // ── Debates ───────────────────────────────────────────────────
  tool(
    'samvidhan_debates_list',
    'List 18th-Lok-Sabha debates (paginated). Filter by type, session, or speaker (person id). Returns rows + total + type facets. Order: the date (newest first). In a date: the session and the record number of the source, highest first (samvidhan#288).',
    {
      type: z.string().optional().describe('Debate type'),
      session: z.string().optional().describe('Session label/number'),
      person: z.number().int().optional().describe('Speaker person id'),
      limit,
      offset,
    },
    (a) => apiGet('/debates', a as Query),
  );

  // ── Questions ─────────────────────────────────────────────────
  tool(
    'samvidhan_questions_list',
    'List 18th-Lok-Sabha parliamentary questions (paginated). Filter by type, ministry id, or asker (person id). Returns rows + total + type facets. Order: the date (newest first). In a date: the type (Starred, Unstarred), then the question number (samvidhan#288).',
    {
      type: z.string().optional().describe('Question type, e.g. "Starred"'),
      ministry: z.number().int().optional().describe('Ministry id the question was put to'),
      person: z.number().int().optional().describe('Asker person id'),
      limit,
      offset,
    },
    (a) => apiGet('/questions', a as Query),
  );

  // ── Committees ────────────────────────────────────────────────
  tool('samvidhan_committees_list', 'List parliamentary committees with tabled-report counts.', {}, () =>
    apiGet('/committees'),
  );
  tool(
    'samvidhan_committee_get',
    'Get one committee and its tabled reports (title, number, chamber, date, official PDF URL). Reports: the date presented (newest first), then the Lok Sabha and the report number (samvidhan#288).',
    { id: z.number().int().describe('Committee id') },
    (a) => apiGet(`/committees/${a.id}`),
  );

  // ── Press ─────────────────────────────────────────────────────
  tool(
    'samvidhan_press_list',
    'List recent PIB press releases (title, ministry, date, summary, URL).',
    {},
    () => apiGet('/press'),
  );

  // ── Session-live status ───────────────────────────────────────
  tool(
    'samvidhan_parliament_status',
    'Is the House sitting? Per-house tri-state (sitting announced today / session underway / in recess) from the ANNOUNCED calendar \u2014 schedule, not record: an announced sitting is not a confirmed one, the calendar is known only through the ingested horizon, and the week strip\u2019s record overlay exists only inside the bulletin feed window. Includes the state-driven session recap (running session or last completed, coverage-gated) and run_log stamps.',
    {},
    () => apiGet('/parliament'),
  );

  tool(
    'samvidhan_sources',
    'The evidence tiers: every source the archive rests on (kind, fetch date, sha256, facts-backed count from provenance) plus the capture tier of every amendment Act on record (the pipeline\u2019s parse_status, verbatim: text-layer / ocr-layer / scanned / no-english-primary) with per-amendment field-gap counts. A tier describes the SOURCE DOCUMENT \u2014 how its text was captured \u2014 never the trustworthiness of derived data; the gap counts record what the pipeline refused to assert rather than guess. A null sha256 is "source pending verification", a recorded state. provenanceTotal counts field-level rows. A source of kind wikipedia, wikidata, prs or news is not a primary source.',
    {},
    () => apiGet('/sources'),
  );

  tool(
    'samvidhan_record_book',
    'The Record Book: mechanical superlatives over the archive \u2014 busiest day per stream (four cards, never merged; the question stream\u2019s daily cap makes 108 days share its record), longest recorded recess per house, session extremes under two printed rules, the multi-site amendment instruction, the most-edited article (two rules), the 395-numbers structure facts, the oldest committee still filing, the most co-signed question (resolved askers shown against the raw source string), the ministry that has laid the most papers (plus the unresolved remainder the rankings drop), the largest and smallest recorded edits, the most documented day (distinct datasets, not row volume), records from the future split into recorded terms v announced schedule, the unbroken Rajya Sabha session series beside the Lok Sabha restarts, and the weekdays the House sits (weekend sittings listed; a zero is a true observed zero). Every card carries its printed rule, window, and caveat in the registry, and the payload answers for every registered card; the daily card is day_of_year mod cardCount \u2014 a published rotation, never hand-picked. No negative per-person or per-party superlatives exist, by construction.',
    {},
    () => apiGet('/records'),
  );

  tool(
    'samvidhan_methodology',
    'The methodology registry: for every registered figure on the site \u2014 how it is computed, what population it is counted over, what it deliberately excludes, its honesty caveats, and a repo permalink to the query itself. The same registry renders the site\u2019s per-figure footnotes and its /methodology page, so a footnote and the page cannot disagree, and a build-time drift test fails if a named query stops being exported or a source path moves. Also returns the reconciliation match rates quoted verbatim from each ingest job\u2019s run_log note with its run date \u2014 never recomputed, and a job with no successful run is reported as a gap rather than a stale number.',
    {},
    () => apiGet('/methodology'),
  );

  tool(
    'samvidhan_stat',
    'A citable figure by its registry id: the value recomputed live, the full methodology (how it is computed, what it is counted over, what it excludes, its caveats, a repo permalink), the data vintage, and the snapshot history. Pass as_of=YYYY-MM-DD to REPLAY the figure as it stood at or before that date \u2014 a replayed value carries computedAt, the date that value was first recorded (a row is stored only when the value changes, so the value is unchanged since that date; it is not the date of a computation), and is never today\u2019s figure re-labelled. An as_of before the first snapshot returns replayed: null, because history is not backfillable and an uncaptured figure cannot be reconstructed. Stat ids are additive-only: an id that has ever resolved keeps resolving to the same figure, so a citation stays valid. Returns 404 for an id that was never published.',
    {
      id: z.string().describe('Registry stat id, e.g. "article-reconstruction-coverage"'),
      as_of: z
        .string()
        .optional()
        .describe('YYYY-MM-DD — replay the figure as of this date, from snapshots'),
    },
    (a) => apiGet(`/stat/${encodeURIComponent(String(a.id))}`, { as_of: a.as_of as string | undefined }),
  );

  tool(
    'samvidhan_article_versions',
    'Per-version citations for one reconstructed article: every text version with its span, a SHA-256 of the exact version text (so a quotation can be verified against it), and a ready citation string. Each citation carries its own coverage disclaimer INSIDE the string, because a citation that travels without its scope will be read as authoritative \u2014 an open validTo means no ARCHIVED amendment ended that version, never that the text is still in force, since an unarchived amendment could have changed it (samvidhan_coverage_get gives how many amendments are archived). Judicial status reads \u201cnot yet assessed in this archive\u201d: the schema default is not a finding about litigation history. The citation format is Samvidhan\u2019s own published convention, not an official standard. AR-5 (samvidhan#283): `validFrom` is null where no source states the date; never read it as 1950. `basis` is how the held text was read (see samvidhan_article_get). `attribution` (null or {act, footnotes[]}) names the Act that the India Code footnotes name for the text: a footnote statement, never an operation. `validFromSources[]` quote the passages that state a date that no operation gives. AR-6 (samvidhan#284): `meta.article.inForce` is false for an article that an Act inserted and a later Act omitted, and `meta.article.omittedBy` names the Act of the omission, its date and the stub of the India Code edition (as in samvidhan_article_get). Its 1 version is the text that the inserting Act quotes, with `validTo` the date of the omission. 404 for an article this archive has not reconstructed.',
    { ref: z.string().describe('Article ref, e.g. "art_15"') },
    (a) => apiGet(`/articles/${encodeURIComponent(String(a.ref))}/versions`),
  );

  tool(
    'samvidhan_operation_ledger',
    'The clause-granular constitutional edit history: one row per operation recorded in the archived amendment Acts, joined to its target provision, instrument, and source, with full before/after texts (not diffs). The NATURAL KEY is (opId, site) \u2014 never opId alone: duplicate opIds are real, distinct edit sites within one instruction, and deduplicating on opId deletes real omissions. The response carries its own conservation identity, checkable from the rows: text-bearing operations + text-null operations (each paired with its typed gap reason) + struck rows = every operation the source Acts log. A struck row is an edit the Act announces in its arrangement of sections but its enacted section does not make \u2014 recorded, deliberately not loaded as an operation. Doubly partial: only the archived amendments are in it (samvidhan_coverage_get gives the count), and ops_complete is false on all of them, so this is a floor on recorded change, never a complete edit history. Each row has `witness` (AR-4 samvidhan#282): `null` for a text-layer row and for a typed gap, else an object for an operation of a scanned Act whose text is the OCR read of the Act\'s own scan: `read` (OCR density and how the read was cut), `editions[]` (each pinned consolidated edition, `sourceId`, `edition`, `page`, that prints the same words under the article), `before` (an edition footnote that quotes the old words of an omission), `disagreement`. The edition witnesses the read: it shows that the read has no error and is never the source of a letter. It does not show that the edition prints the enacted words, because both editions print the text in force. A typed gap of kind ocr_differs_from_witness holds an OCR read that an edition corrects at a few characters: no text is asserted for it. AR-6 (samvidhan#284): `wefSource` is where `effectiveFrom` comes from: "footnote" (a footnote of the consolidated edition states the date), "stub" (the date of the canonical log, with no confirming footnote), "none" (no footnote gives a date: a typed gap, `effectiveFrom` null), "wef_ambiguous" (the footnotes that match the row state no one date or basis: a typed gap, `effectiveFrom` null), or a basis that the edition states, with `effectiveFrom` null and no gap: "not_notified" (date not notified), "yet_to_be_notified" (date yet to be notified), "retrospective" (with retrospective effect). `wefFootnote` is null or {source, edition, page, marker, text}: the footnote that gives the date or the basis, verbatim, with its page of the pinned PDF. `marker` is the number of the footnote on its page, and null for a note that the edition prints with no number. A row with no date and a stated basis is not a gap. A struck row has null in both. AR-11 (samvidhan#297): `wefSource` also takes "act" (the commencement words of the Act state the date) and "edition_stub" (the stub line that the edition prints for an omitted article states it). For both, `wefPassage` is {source, page, text}: the words verbatim, with the key of the pinned PDF and its 1-based page. The key "caa_NNN_act_pdf" is the print of the Act (its URL is `sourceUrl` of the row). The key "indiacode_consolidated" is the India Code edition of May 2022. `wefFootnote` is null for both. A row with `wefSource` "none" has a typed gap of its date. Its kind is "wef_by_notification" (the Act leaves the date to a notification of the Central Government: the notification is the file to obtain), "wef_no_commencement_clause" (the Act has no commencement words for the section: no rule of law supplies a date, and the General Clauses Act, 1897, s. 5 is not applied) or "wef_not_found". `gaps[]` lists every typed gap of the op id of the row as {kind, field, reason}: the gap of the text (field "operative_text") first, then by field and kind. It is [] for a row with no gap and for a struck row. `gapKind` and `gapReason` are the first entry of `gaps[]`, so a text-null row shows its text gap there. A struck row has `gapKind` "struck". A row with `wefSource` "none" holds the gap of its date in `gaps[]`. `actDate` is the date printed under the long title of the Act, or null where the record does not hold the date. `wefBasis` is "retrospective" where `effectiveFrom` is earlier than `actDate`, else null. It compares 2 held dates when the row is served. It gives no date and states no law. The CSV has `wefSource`, `wefFootnotePage` and `wefFootnoteText`, then `actDate`, `wefBasis`, `wefPassagePage` and `wefPassageText`. The CSV column `gapKinds` holds the kinds of `gaps[]` in their order, separated by "; ".',
    {},
    () => apiGet('/operations'),
  );

  // ── Bulletins ─────────────────────────────────────────────────
  tool(
    'samvidhan_bulletins_list',
    'Lok Sabha Bulletin Part II items — the House’s daily notice of its business. Paginated item list (date, ref no, subject, section, official URL) with an optional exact-section filter, plus the full per-section mix and the between-sittings split (items issued on announced sitting dates vs between them). Coverage begins 2025-11-03 and is cursor-fed — recent, never near-live, never backfilled; section names are verbatim filing labels; an issuance date carries no claim about chamber activity that day. Order: the date (newest first). In a date: the session, then the number at the end of the ref no, highest first (samvidhan#288).',
    {
      section: z.string().optional().describe('Exact section name (verbatim filing label)'),
      limit,
      offset,
    },
    (a) => apiGet('/bulletins', a as Query),
  );

  // ── Governments ───────────────────────────────────────────────
  tool('samvidhan_governments_list', 'List PM tenures (governments) with amendment counts. articlesTouched counts the reconstructed articles that the Acts of the government changed: a version that an Act made, or an omission by an Act of an article that the archive holds. omittedNotHeld counts the articles that the Acts of the government omitted and that the archive holds no text of: they are a gap and are not in articlesTouched. The government layer is from Wikidata. It is not a primary source and stays until the government pages are read. AR-6 (samvidhan#284 F2): the amendment counts are the Acts whose `actDate` is in the tenure. An Act with no `actDate` is in no tenure. Order: the start date, then the name (samvidhan#288).', {}, () =>
    apiGet('/governments'),
  );
  tool(
    'samvidhan_government_get',
    'Get one government (PM, party, tenure) and the amendments it passed. The government layer is from Wikidata. It is not a primary source and stays until the government pages are read. AR-6 (samvidhan#284 F2): the amendments of a government are the Acts whose `actDate` is in its tenure. An Act whose date in force is in the tenure and whose `actDate` is not, is not listed. Amendments: by actDate, then the Act number (samvidhan#288).',
    { id: z.number().int().describe('Government id') },
    (a) => apiGet(`/governments/${a.id}`),
  );

  // ── People ────────────────────────────────────────────────────
  tool(
    'samvidhan_people_list',
    'List people (MPs, bill movers, PMs), paginated. Filter by name (q) or house. RF-18 (samvidhan#288): each row has terms, the list of each term of the person (house, party, partyAbbr, constituency, status; partyAbbr is null for a party with no abbreviation on record): Lok Sabha terms first, by the last Lok Sabha of the member record; then Rajya Sabha terms by fromDate, newest first. house, constituency and party of the row are the values of 1 picked term: the term with status Sitting; with no Sitting term and terms in 1 House only, the latest term of that House. They are null when the member lists do not decide 1 term: a Sitting term in each House, no Sitting term and terms in both Houses (the Lok Sabha list prints no term date), or 2 terms with an equal key. A null is then not a missing value: read terms, and do not pick a term. The house filter matches a person with any term in the House. RF-16 (samvidhan#286): each row has unprovenJoin, null or an object { reason, siblings }. A person row holds 2 or more member records only when a committed record proves that they are 1 person. When the Sansad lists print 2 or more member records under 1 name and no record joins them, each has its own row and each row has unprovenJoin: reason is the text of the gap, and siblings are the other rows of the name, as { personId, members: [{ house, mpsno }] }. unprovenJoin states that no record joins the member records. It does not state that they are different persons, and the row that kept the older id is a rule of the loader, not a statement about the member. A row that took a member record by name (a Prime Minister or a bill mover) has unprovenJoin with no siblings.',
    {
      q: z.string().optional().describe('Name search'),
      house: z.string().optional().describe('lok_sabha | rajya_sabha'),
      limit,
      offset,
    },
    (a) => apiGet('/people', a as Query),
  );
  tool(
    'samvidhan_person_get',
    'Get a full MP profile: terms, portfolios, amendments moved, governments led, question/debate activity, a distributional scorecard (median/percentile — volume, not a verdict), and earlierNames: each name that Sansad printed for this member in an earlier roster capture, as [{ name, retrieved, sourceUrl }] (retrieved = the capture date; an empty array when there is none). Only a print that Sansad printed is listed. The record gives no reason for a change of name. An id whose row a loader merged into another person row returns the profile of the row that survived (the API answers 308 to it): person.id is then the survivor\'s id, not the id asked for. wikidataId is an outside link and the proof of a merge. It is not a fact. For a constitution amendment, the mover is public only where the enacted Act prints the full name. RF-18 (samvidhan#288): terms are in 2 groups by House. Lok Sabha terms: by the last Lok Sabha of the member record, newest first; the Lok Sabha list prints no term date, so fromDate and toDate are null. Rajya Sabha terms: by fromDate, newest first. The order does not place a Lok Sabha term against a Rajya Sabha term in time. portfolios are in the order of the Cabinet Secretariat list. RF-16 (samvidhan#286): unprovenJoin is null, or { reason, siblings } when no committed record joins this row\'s member records to the rows of the same name (see samvidhan_people_list). A person with a committed proof of a join has terms in both Houses and unprovenJoin null. An id that a split kept answers with its own member record: it does not redirect.',
    { id: z.number().int().describe('Person id') },
    (a) => apiGet(`/people/${a.id}`),
  );

  // ── Constituencies (Find your MP) ─────────────────────────────
  tool(
    'samvidhan_constituencies_list',
    'List all ~540 sitting-MP Lok Sabha constituencies: seat, current MP, party, state, slug ("Find your MP").',
    {},
    () => apiGet('/constituencies'),
  );
  tool(
    'samvidhan_constituency_get',
    "Get one constituency: its sitting MP, party, state, and that MP's 18th-LS question & debate counts.",
    { slug: z.string().describe('Constituency slug, e.g. "varanasi"') },
    (a) => apiGet(`/constituencies/${encodeURIComponent(String(a.slug))}`),
  );

  // ── Ministries ────────────────────────────────────────────────
  tool('samvidhan_ministries_list', 'List ministries with papers-laid counts.', {}, () => apiGet('/ministries'));
  tool(
    'samvidhan_ministry_get',
    'Get one ministry: current minister(s), papers laid, and count of questions put to it. Ministers are in the order of the Cabinet Secretariat list (category, then serial). Papers: the date (newest first); the source gives no order in a date, so papers of 1 date are in title order (samvidhan#288).',
    { id: z.number().int().describe('Ministry id') },
    (a) => apiGet(`/ministries/${a.id}`),
  );

  // ── States (geography of the sitting House) ───────────────────
  tool(
    'samvidhan_states_get',
    'The geography of the sitting 18th Lok Sabha: per-state delegations (sitting seats, question credits, per-seat rate, per-member median, party composition — alphabetical, never ranked), the Council of Ministers by each minister\u2019s latest seat state (bare counts, no population baseline; no-roster-term ministers stated as a gap), and each party\u2019s state footprint (states spanned over sitting terms; describes the House today, not election day). RF-18 (samvidhan#288): the state of a minister is the state of 1 picked term: the term with status Sitting; with no Sitting term and terms in 1 House only, the latest term of that House. council.stateNotDecided counts the ministers with 2 or more terms and no picked term. They are in no state: a gap, not a guess.',
    {},
    () => apiGet('/states'),
  );

  // ── Language (the Constitution as text) ───────────────────────
  tool(
    'samvidhan_language_get',
    'Drafting-device counts over the reconstructed Constitution text (a biased subset \u2014 every count is a minimum): provisos, Explanations, notwithstanding/subject-to, shall/may token frequencies, and every "by law" occurrence with its quoted span. Returns the registry-versioned published rules (with their recorded hand-validation) alongside per-article counts \u2014 textual classification only, never legal effect.',
    {},
    () => apiGet('/language'),
  );

  // ── Elections ─────────────────────────────────────────────────
  tool(
    'samvidhan_elections_get',
    'Get a general-election party-wise seat result (defaults to 2024 Lok Sabha).',
    {
      year: z.number().int().optional().describe('Election year, default 2024'),
      house: z.string().optional().describe('House, default "Lok Sabha"'),
    },
    (a) => apiGet('/elections', a as Query),
  );

  // ── Analysis ──────────────────────────────────────────────────
  tool(
    'samvidhan_trends_get',
    'Amendment trends: amendments per decade, per lead party, most-amended articles, per government.',
    {},
    () => apiGet('/trends'),
  );
  tool(
    'samvidhan_scrutiny_get',
    'Legislative-scrutiny metrics over the bills of the Sansad bill register, all types (register rows only: a bill kept from the amendment record is not counted): passage speed, the stage counts (stagedBills, committeeReferred), and recorded-vote coverage, with honest gaps. No committee share is computed: the register does not record every referral, so committeeShare is always null and committeeShareGap gives the rule id (bill-committee-share-v1) and the gap text.',
    {},
    () => apiGet('/scrutiny'),
  );
  tool(
    'samvidhan_activity_get',
    'Parliamentary activity: most-active members, party participation, debate-type mix (descriptive volume, not a verdict). RF-18 (samvidhan#288): the party of a member is the party of 1 picked Lok Sabha term: the term with status Sitting, or with no Sitting term the term of the last Lok Sabha of the member. partyNotDecided (mps, questions, debates) counts the active members whose Lok Sabha term the member list does not decide. They are in no party total.',
    {},
    () => apiGet('/activity'),
  );
  tool(
    'samvidhan_insights_get',
    'Insights bundle: headline figures, ministry scrutiny, and session-over-session activity. No committee share is computed for bills: summary.committeePct is always null, and summary.committeeShareGap gives the rule id (bill-committee-share-v1) and the gap text.',
    {},
    () => apiGet('/insights'),
  );
  tool('samvidhan_changelog_get', 'Data-build changelog: the latest run of each ingestion step.', {}, () =>
    apiGet('/changelog'),
  );

  // ── Trust surfaces ────────────────────────────────────────────
  tool(
    'samvidhan_coverage_get',
    'The state of the record: amendments.enacted (the enacted Acts), amendments.onRecord (the Acts with a record), amendments.changesRecorded (the Acts whose changes to the text are recorded: a reconstructed version or a filled row in the operation ledger; amendments.archived is the same number), reconstructed articles vs the live-article universe (live counts, summed — never a static file), per-dataset date spans with row counts (data.spans — a bar shows the span of dates present, never completeness), typed operation gaps with their verbatim reasons, and the gap-census run date. Hatched/unreconstructed means "not yet done by this archive", never "never amended".',
    {},
    () => apiGet('/coverage'),
  );
  tool(
    'samvidhan_gaps_get',
    'The Gap Ledger: every recorded gap in the archive, grouped by kind/entity with all reasons verbatim. Null kind = the unclassified-legacy bucket (never excluded). Most gaps are backlog (records exist, not yet archived). Kind changes_not_recorded marks an amendment Act on record whose changes to the text are not yet recorded. Kind missing_amendment marks an enacted Act with no record. Kind source_gap marks a gap in the government record (no English primary is published); byKind gives its count. Kind ocr_not_run marks an operation whose pinned English scan no OCR pass has read yet. Entity type act_section (samvidhan#285) marks a change that a section of an amendment Act makes and that the archive knows of and does not record: 1 row for each such change, entityRef caa_NNN_sN (Act number, section number), kinds directive_not_read, directive_sentence_without_operation, footnote_site_without_operation and cited_section_not_split. Such a row names no article, no text and no operation type. kindLabels gives the plain words of these kinds. The count of these rows is a floor.',
    {},
    () => apiGet('/gaps'),
  );

  // ── Learn ─────────────────────────────────────────────────────
  tool(
    'samvidhan_glossary_get',
    'The living glossary: the working vocabulary of Parliament and the Constitution — each term with a cited plain-language definition, a LIVE count from the archive, its coverage window (e.g. questions = 18th Lok Sabha only), and a drill URL into the real rows. Zero-row concepts carry a zeroNote in words, never a bare 0.',
    {},
    () => apiGet('/glossary'),
  );

  // ── Search ────────────────────────────────────────────────────
  tool(
    'samvidhan_search',
    'Search the whole archive: articles, amendments, people, governments, bills, and full-text over questions, debates, committee reports, and press. Each bill row has record, the source of its values: "sansad-register" (the Sansad bill register) or "amendment-record" (derived from the amendment record of an enacted Act, not the register).',
    { q: z.string().min(2).describe('Search query (min 2 characters)') },
    (a) => apiGet('/search', { q: String(a.q) }),
  );

  // ── News ──────────────────────────────────────────────────────
  tool(
    'samvidhan_news_list',
    'List external news matched to Samvidhan entities — link-back only (headline, source, date, url, feed snippet, and the publisher cover image URL; never full text, and images are referenced from the publisher CDN, never hosted). Filter by entity (e.g. "person:123", "bill:45", "debate:12"), source outlet, date range, or a full-text query. Returns rows + total + source facets; each row carries imageUrl (string or null). The layer is press coverage: meta.label is "press coverage". It is not Samvidhan\'s own record, and no fact of the record rests on a news item.',
    {
      q: z.string().optional().describe('Full-text query over headline + snippet'),
      entity: z.string().optional().describe('Scope to one entity, e.g. "person:123" or "bill:45"'),
      source: z.string().optional().describe('Outlet name, e.g. "The Hindu"'),
      from: z.string().optional().describe('Earliest publish date, YYYY-MM-DD'),
      to: z.string().optional().describe('Latest publish date, YYYY-MM-DD'),
      limit,
      offset,
    },
    (a) => {
      const query = { ...(a as Query) };
      // The API takes entityType + entityRef; the tool takes one ergonomic "type:key" entity.
      if (typeof query.entity === 'string') {
        query.entityType = query.entity.split(':')[0];
        query.entityRef = query.entity;
        delete query.entity;
      }
      return apiGet('/news', query);
    },
  );
}
