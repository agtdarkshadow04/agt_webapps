--
-- PostgreSQL database dump
--

\restrict 6FMubLieyLfC4HFN61aXKl1k5oD2N2J6DUO9LocHYb6p33hqqbR239bea1fNWFq

-- Dumped from database version 18.7 (Ubuntu 18.7-1.pgdg24.04+5)
-- Dumped by pg_dump version 18.7 (Ubuntu 18.7-1.pgdg24.04+5)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: admin; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.admin (id, username, password_hash, created_at, updated_at) FROM stdin;
t	admin	scrypt$32768$8$1$MNztqo9Z3Iead2wHiqDnig==$rF7qPo79nBPcfvcO+LxmeRlBdQ6Sx0yWfLGQUoOvKCyMa0CU0MuKlaf5Uyk7haGfLY3aEXk8glm/VdnyycRoig==	2026-12-29 02:25:55.133225+00	2026-12-29 02:25:55.133225+00
\.


--
-- Data for Name: app_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_users (user_id, display_name, email, last_seen_at, created_at, updated_at) FROM stdin;
8c60102d-54c8-4da7-b1bd-a72d726a150d	Rigel	\N	2026-12-29 02:25:56.748514+00	2026-12-29 02:25:56.582344+00	2026-12-29 02:25:56.748514+00
796fd2b0-901a-42ef-95a7-e1ebdf871460	rigel	\N	2026-12-29 02:25:56.761146+00	2026-12-29 02:25:56.761146+00	2026-12-29 02:25:56.761146+00
942e73b3-6054-45a2-a984-1c22a0514a10	Vega	vega@example.org	2026-12-29 02:25:56.785323+00	2026-12-29 02:25:56.52683+00	2026-12-29 02:25:56.785323+00
8190822c-5d2f-4f1f-b5d2-fbeae419d095	Old Hand	\N	2026-12-29 02:25:56.799616+00	2026-12-29 02:25:56.799616+00	2026-12-29 02:25:56.799616+00
e3f18976-7b82-48cf-bbb3-1c1cfcef4704	The Extremely Long Traveller Name of the Outer Rim Expedition	\N	2026-12-29 02:25:56.812678+00	2026-12-29 02:25:56.812678+00	2026-12-29 02:25:56.812678+00
5f1f0a3e-1c44-4c0e-9d7a-6b7f3c1d2e4f	Rigel	\N	2026-12-29 02:26:06.169848+00	2026-12-29 02:26:06.169848+00	2026-12-29 02:26:06.169848+00
\.


--
-- Data for Name: article_images; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.article_images (id, article_id, uploaded_by, mime_type, size_bytes, sha256, created_at, updated_at) FROM stdin;
48a9404a-bdea-4055-a432-b07d4ed407e0	\N	8c60102d-54c8-4da7-b1bd-a72d726a150d	image/gif	42	ef1955ae757c8b966c83248350331bd3a30f658ced11f387f8ebf05ab3368629	2026-12-29 02:25:56.582344+00	2026-12-29 02:25:56.582344+00
b1a5cf3c-ba44-4ec6-9f7f-833d30ea1173	\N	8c60102d-54c8-4da7-b1bd-a72d726a150d	image/png	74	31ec98a7ef117fd028d5fa9fc38668a4265e2771d70ce0bbf28ead35806db2e5	2026-12-29 02:25:56.621654+00	2026-12-29 02:25:56.621654+00
5dc3c866-6a79-4992-bd6d-a1a5c1f193f1	39cbd5d8-94df-4362-bfd9-d5823cb52f5b	942e73b3-6054-45a2-a984-1c22a0514a10	image/png	99	a4ebf4255515dc963028b76d2a9f491bd40877c36f99be7cdd9be4d307f87029	2026-12-29 02:25:56.568991+00	2026-12-29 02:25:56.635877+00
6cfe9408-6fda-4721-8209-c5f2a1cc0515	39cbd5d8-94df-4362-bfd9-d5823cb52f5b	942e73b3-6054-45a2-a984-1c22a0514a10	image/png	140	446d98c74b6e2263f9db20245fe26a954fafcbe2513ec5dc14c9be518dedb5b5	2026-12-29 02:25:56.52683+00	2026-12-29 02:25:56.665004+00
\.


--
-- Data for Name: article_revisions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.article_revisions (article_id, version, title, content, is_protected, revised_at, revised_by, is_pinned, visibility, is_verified, tag_ids) FROM stdin;
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	1	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab, C:\\new\\table, and a line:\n\n\\.\n\n![An old map](/api/images/5dc3c866-6a79-4992-bd6d-a1a5c1f193f1)\n\nคู่มือ हिन्दी.	f	2026-12-29 02:25:56.635877+00	942e73b3-6054-45a2-a984-1c22a0514a10	f	"Public"	f	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	2	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/6CFE9408-6FDA-4721-8209-C5F2A1CC0515)\n\n![Deleted](/api/images/4bb9691a-62b5-44ae-a6f7-44312e7702bf)\n\nAlso https://kb.example.org/api/images/6cfe9408-6fda-4721-8209-c5f2a1cc0515\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	f	2026-12-29 02:25:56.665004+00	942e73b3-6054-45a2-a984-1c22a0514a10	f	"Public"	f	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	3	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/6CFE9408-6FDA-4721-8209-C5F2A1CC0515)\n\n![Deleted](/api/images/4bb9691a-62b5-44ae-a6f7-44312e7702bf)\n\nAlso https://kb.example.org/api/images/6cfe9408-6fda-4721-8209-c5f2a1cc0515\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	f	2026-12-29 02:25:56.690825+00	942e73b3-6054-45a2-a984-1c22a0514a10	t	"Public"	f	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	4	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/6CFE9408-6FDA-4721-8209-C5F2A1CC0515)\n\n![Deleted](/api/images/4bb9691a-62b5-44ae-a6f7-44312e7702bf)\n\nAlso https://kb.example.org/api/images/6cfe9408-6fda-4721-8209-c5f2a1cc0515\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 02:25:56.71156+00	942e73b3-6054-45a2-a984-1c22a0514a10	t	"Public"	f	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	5	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/6CFE9408-6FDA-4721-8209-C5F2A1CC0515)\n\n![Deleted](/api/images/4bb9691a-62b5-44ae-a6f7-44312e7702bf)\n\nAlso https://kb.example.org/api/images/6cfe9408-6fda-4721-8209-c5f2a1cc0515\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 02:25:56.73001+00	942e73b3-6054-45a2-a984-1c22a0514a10	t	"Public"	t	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
8f8d0d53-9853-42d0-9eb1-aeb6bdf1f8c5	1	Internal field notes	Notes that every member may read, written long ago.	f	2026-12-29 02:25:56.748514+00	8c60102d-54c8-4da7-b1bd-a72d726a150d	f	"Internal"	f	{}
8f8d0d53-9853-42d0-9eb1-aeb6bdf1f8c5	2	Internal field notes	Notes that every member may read, corrected since.	f	2026-12-29 02:25:56.761146+00	796fd2b0-901a-42ef-95a7-e1ebdf871460	f	"Internal"	f	{}
5f81b452-b641-48df-8030-198cebdf264a	1	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 02:25:56.773905+00	942e73b3-6054-45a2-a984-1c22a0514a10	f	"Admin"	f	{}
5f81b452-b641-48df-8030-198cebdf264a	2	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 02:25:56.785323+00	942e73b3-6054-45a2-a984-1c22a0514a10	f	1	f	{}
c98ffb73-2783-4a1a-b139-9a7854fb8010	1	What the old hand knew	The writer of this article has left the alliance since.	f	2026-12-29 02:25:56.799616+00	8190822c-5d2f-4f1f-b5d2-fbeae419d095	f	3	f	{06ee084c-5524-48cf-97fc-ca87bd494518}
b8fe96b6-76c8-40a3-9e5c-4256a6569c52	1	Naming ships	How to name a ship, step by step, for new travellers.	f	2026-12-29 02:25:56.812678+00	e3f18976-7b82-48cf-bbb3-1c1cfcef4704	f	0	f	{}
\.


--
-- Data for Name: articles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.articles (id, title, content, is_protected, created_at, created_by, updated_at, modified_by, version, is_pinned, visibility, is_verified, tag_ids) FROM stdin;
39cbd5d8-94df-4362-bfd9-d5823cb52f5b	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/6CFE9408-6FDA-4721-8209-C5F2A1CC0515)\n\n![Deleted](/api/images/4bb9691a-62b5-44ae-a6f7-44312e7702bf)\n\nAlso https://kb.example.org/api/images/6cfe9408-6fda-4721-8209-c5f2a1cc0515\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 02:25:56.635877+00	942e73b3-6054-45a2-a984-1c22a0514a10	2026-12-29 02:25:56.73001+00	942e73b3-6054-45a2-a984-1c22a0514a10	5	t	"Public"	t	{168504a5-7aa7-40af-88b2-b7c598549d81,06ee084c-5524-48cf-97fc-ca87bd494518,ab1a5b64-a60c-475d-ae17-b56438fada4b}
8f8d0d53-9853-42d0-9eb1-aeb6bdf1f8c5	Internal field notes	Notes that every member may read, corrected since.	f	2026-12-29 02:25:56.748514+00	8c60102d-54c8-4da7-b1bd-a72d726a150d	2026-12-29 02:25:56.761146+00	796fd2b0-901a-42ef-95a7-e1ebdf871460	2	f	"Internal"	f	{}
5f81b452-b641-48df-8030-198cebdf264a	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 02:25:56.773905+00	942e73b3-6054-45a2-a984-1c22a0514a10	2026-12-29 02:25:56.785323+00	942e73b3-6054-45a2-a984-1c22a0514a10	2	f	1	f	{}
c98ffb73-2783-4a1a-b139-9a7854fb8010	What the old hand knew	The writer of this article has left the alliance since.	f	2026-12-29 02:25:56.799616+00	8190822c-5d2f-4f1f-b5d2-fbeae419d095	2026-12-29 02:25:56.799616+00	8190822c-5d2f-4f1f-b5d2-fbeae419d095	1	f	3	f	{06ee084c-5524-48cf-97fc-ca87bd494518}
b8fe96b6-76c8-40a3-9e5c-4256a6569c52	Naming ships	How to name a ship, step by step, for new travellers.	f	2026-12-29 02:25:56.812678+00	e3f18976-7b82-48cf-bbb3-1c1cfcef4704	2026-12-29 02:25:56.812678+00	e3f18976-7b82-48cf-bbb3-1c1cfcef4704	1	f	0	f	{}
\.


--
-- Data for Name: local_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.local_users (id, username, password_hash, display_name, email, role, is_active, created_at, updated_at, session_version, auth_source, iam_traveller_id, iam_traveller_name, iam_permission, iam_synced_at, security_level) FROM stdin;
942e73b3-6054-45a2-a984-1c22a0514a10	vega	scrypt$32768$8$1$s8vyiZhJFZGaeq7dKuyPGQ==$ECVdj0zeEuHRNna0kzWa+FV6Zz0NlgSKrOipQ7fuEzURe0ItXIl2oc0idFMVACnsMPKQriLHNrXyqlHu/Dq2uw==	Vega	vega@example.org	Moderator	t	2026-12-29 02:25:55.246875+00	2026-12-29 02:25:55.246875+00	1	local	\N	\N	\N	\N	5
8c60102d-54c8-4da7-b1bd-a72d726a150d	rigel	scrypt$32768$8$1$qZG/m6qpj5f9Bd/gISVHYQ==$WyJUQIyZhMPheJqv7TWEZi8Z3YIK+sqB+Sl+3sFMRaolQEqi0TVcL5yjc1pwCjH6oGQ8BshfnrYaCK1UUsh6vQ==	Rigel	\N	Editor	t	2026-12-29 02:25:55.480012+00	2026-12-29 02:25:55.480012+00	1	local	\N	\N	\N	\N	2
796fd2b0-901a-42ef-95a7-e1ebdf871460	rigel.two	scrypt$32768$8$1$hEnc2MopNeKgA7Lix9Irtg==$1O4IbLYJeDUq9HYrAjBqOL6giQ37YajDxdpGzZyC4hB6O2CzbvNG3VBmVWJmTFsvhZ574Im4HwtxXk1DhXFOPw==	rigel	\N	Editor	t	2026-12-29 02:25:55.681348+00	2026-12-29 02:25:55.681348+00	1	local	\N	\N	\N	\N	1
e3f18976-7b82-48cf-bbb3-1c1cfcef4704	long.name	scrypt$32768$8$1$ifHWypj3pZ+7K7xLPFJLoQ==$UPIcibiDduaf3mnc6mg7eXYNYhbZ7Qv0Z3UsAR1/yCCz29C4pwsf8/k+oxWI0FCBOZljoJv2OkY4sbF/dIVu/g==	The Extremely Long Traveller Name of the Outer Rim Expedition	\N	Editor	t	2026-12-29 02:25:55.868908+00	2026-12-29 02:25:55.868908+00	1	local	\N	\N	\N	\N	1
1037bb7b-535c-4dbb-aa74-6a787459cd63	idle	scrypt$32768$8$1$PC2F2IEi/POwtyuw+bIbcA==$Z4+BAARodfzyOF/0EvRcBxCV0uyKkrJmoiIR9rT+zvpyp0rSs6SWk97BayuKRRA4gS9aaV9wzL4fuqikxZeyfw==	Idle One	\N	Editor	f	2026-12-29 02:25:56.285554+00	2026-12-29 02:25:56.832335+00	2	local	\N	\N	\N	\N	0
5f1f0a3e-1c44-4c0e-9d7a-6b7f3c1d2e4f	\N	\N	Rigel	\N	Moderator	t	2026-12-29 02:26:06.171553+00	2026-12-29 02:26:06.171553+00	1	agt_iam	traveller-77	Rigel	SUBADMIN1	2026-12-29 02:26:06.171553+00	4
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (version, name, applied_at) FROM stdin;
1	initial	2026-12-29 02:25:50.470609+00
2	article_revisions	2026-12-29 02:25:50.483882+00
3	article_pinning	2026-12-29 02:25:50.488782+00
4	article_visibility	2026-12-29 02:25:50.492307+00
5	article_verification	2026-12-29 02:25:50.495537+00
6	canonical_tags_expand	2026-12-29 02:25:50.497931+00
7	canonical_tags_contract	2026-12-29 02:25:50.508105+00
8	local_auth	2026-12-29 02:25:50.511736+00
9	admin	2026-12-29 02:25:50.51633+00
10	agt_visibility	2026-12-29 02:25:50.520661+00
11	rename_user_key	2026-12-29 02:25:50.529872+00
12	admin_account	2026-12-29 02:25:50.53203+00
13	backup_limit_settings	2026-12-29 02:25:50.537023+00
14	admin_account_contract	2026-12-29 02:25:50.539645+00
15	settings_table	2026-12-29 02:25:50.541955+00
16	drop_application_settings	2026-12-29 02:25:50.545138+00
17	auth_sessions	2026-12-29 02:25:50.548823+00
18	spec_storage	2026-12-29 02:25:50.553724+00
19	log_settings	2026-12-29 02:25:50.571658+00
20	agt_iam_members	2026-12-29 02:25:50.574048+00
21	member_security_level	2026-12-29 02:25:50.57763+00
22	article_images	2026-12-29 02:25:50.580107+00
23	remember_me	2026-12-29 02:25:50.58463+00
\.


--
-- Data for Name: settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.settings (key, value, created_at, updated_at) FROM stdin;
site.title	"Field Library"	2026-12-29 02:25:56.847505+00	2026-12-29 02:25:56.847505+00
articles.defaultVisibility	"Internal"	2026-12-29 02:25:56.847505+00	2026-12-29 02:25:56.847505+00
session.rememberMe	true	2026-12-29 02:25:56.847505+00	2026-12-29 02:25:56.847505+00
session.rememberMeDays	14	2026-12-29 02:25:56.847505+00	2026-12-29 02:25:56.847505+00
\.


--
-- Data for Name: tags; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tags (id, name, color, created_at, updated_at) FROM stdin;
168504a5-7aa7-40af-88b2-b7c598549d81	Portal	#B5C3B7	2026-12-29 02:25:56.468823+00	2026-12-29 02:25:56.468823+00
ab1a5b64-a60c-475d-ae17-b56438fada4b	Lore	#101040	2026-12-29 02:25:56.478836+00	2026-12-29 02:25:56.478836+00
\.


--
-- PostgreSQL database dump complete
--

\unrestrict 6FMubLieyLfC4HFN61aXKl1k5oD2N2J6DUO9LocHYb6p33hqqbR239bea1fNWFq

