--
-- PostgreSQL database dump
--

\restrict i0bUpz0y8sOZwuHGRQGvBwmieLafFlF9fWFKHzPbtkeJX4BUg7mQMYw0CwRzsU8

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
t	admin	scrypt$32768$8$1$3XYKZsfQ/osgQLgKT6VCQA==$rcrEhz5d9I07KLIIZEDAAjhIuOe9HXWYnZrIeIPuL+knta/8HBuxSSXLZ3i64vQ+nifxk7A/N2ktbI/G+547SA==	2026-12-29 00:36:39.808475+00	2026-12-29 00:36:39.808475+00
\.


--
-- Data for Name: app_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.app_users (user_id, display_name, email, last_seen_at, created_at, updated_at) FROM stdin;
a79847ce-db76-4ea8-a8d0-a6818cf0d81d	Rigel	\N	2026-12-29 00:36:41.232842+00	2026-12-29 00:36:41.087483+00	2026-12-29 00:36:41.232842+00
b440c7ab-23fd-4a81-bb9e-c0c8c1e83f33	rigel	\N	2026-12-29 00:36:41.241028+00	2026-12-29 00:36:41.241028+00	2026-12-29 00:36:41.241028+00
c0712616-76fe-4ec5-ac63-534958fb8cbc	Vega	vega@example.org	2026-12-29 00:36:41.258224+00	2026-12-29 00:36:41.046402+00	2026-12-29 00:36:41.258224+00
a5cb1a39-a714-40ab-9266-9198eb4bea90	Old Hand	\N	2026-12-29 00:36:41.266505+00	2026-12-29 00:36:41.266505+00	2026-12-29 00:36:41.266505+00
4295d264-dfd3-49c2-857d-8727a8d76f47	The Extremely Long Traveller Name of the Outer Rim Expedition	\N	2026-12-29 00:36:41.275004+00	2026-12-29 00:36:41.275004+00	2026-12-29 00:36:41.275004+00
us-east-1:legacy-user	Founder	founder@example.org	2026-12-29 00:36:41.382327+00	2026-12-29 00:36:41.382327+00	2026-12-29 00:36:41.382327+00
5f1f0a3e-1c44-4c0e-9d7a-6b7f3c1d2e4f	Rigel	\N	2026-12-29 00:36:41.386315+00	2026-12-29 00:36:41.386315+00	2026-12-29 00:36:41.386315+00
\.


--
-- Data for Name: article_images; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.article_images (id, uploaded_by, mime_type, size_bytes, sha256, created_at, updated_at, uploader_type, unused_since) FROM stdin;
505d942f-3394-4f72-ade5-28937b4ba863	a79847ce-db76-4ea8-a8d0-a6818cf0d81d	image/png	74	31ec98a7ef117fd028d5fa9fc38668a4265e2771d70ce0bbf28ead35806db2e5	2026-12-29 00:36:41.114538+00	2026-12-29 00:36:41.114538+00	member	2026-12-29 00:36:41.114538+00
693ba7cc-ce38-4075-93bb-9b5267ce3531	c0712616-76fe-4ec5-ac63-534958fb8cbc	image/png	99	a4ebf4255515dc963028b76d2a9f491bd40877c36f99be7cdd9be4d307f87029	2026-12-29 00:36:41.07833+00	2026-12-29 00:36:41.14509+00	member	\N
14358cba-d227-4823-989d-ab6b4f3cae5e	c0712616-76fe-4ec5-ac63-534958fb8cbc	image/png	140	446d98c74b6e2263f9db20245fe26a954fafcbe2513ec5dc14c9be518dedb5b5	2026-12-29 00:36:41.046402+00	2026-12-29 00:36:41.166486+00	member	\N
d07d7e69-ec02-4c0e-bb7d-26c59fc0e85b	a79847ce-db76-4ea8-a8d0-a6818cf0d81d	image/gif	42	ef1955ae757c8b966c83248350331bd3a30f658ced11f387f8ebf05ab3368629	2026-12-29 00:36:41.087483+00	2026-12-29 00:36:41.232842+00	member	\N
\.


--
-- Data for Name: article_revisions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.article_revisions (article_id, version, title, content, is_protected, revised_at, revised_by, is_pinned, visibility, is_verified, tag_ids, thumbnail_image_id) FROM stdin;
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	1	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab, C:\\new\\table, and a line:\n\n\\.\n\n![An old map](/api/images/693ba7cc-ce38-4075-93bb-9b5267ce3531)\n\nคู่มือ हिन्दी.	f	2026-12-29 00:36:41.14509+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	f	"Public"	f	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	2	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/14358CBA-D227-4823-989D-AB6B4F3CAE5E)\n\n![Deleted](/api/images/c70f56b0-44f3-4e5b-97c7-d06490cf9883)\n\nAlso https://kb.example.org/api/images/14358cba-d227-4823-989d-ab6b4f3cae5e\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	f	2026-12-29 00:36:41.166486+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	f	"Public"	f	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	3	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/14358CBA-D227-4823-989D-AB6B4F3CAE5E)\n\n![Deleted](/api/images/c70f56b0-44f3-4e5b-97c7-d06490cf9883)\n\nAlso https://kb.example.org/api/images/14358cba-d227-4823-989d-ab6b4f3cae5e\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	f	2026-12-29 00:36:41.186118+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	t	"Public"	f	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	4	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/14358CBA-D227-4823-989D-AB6B4F3CAE5E)\n\n![Deleted](/api/images/c70f56b0-44f3-4e5b-97c7-d06490cf9883)\n\nAlso https://kb.example.org/api/images/14358cba-d227-4823-989d-ab6b4f3cae5e\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 00:36:41.201125+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	t	"Public"	f	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	5	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/14358CBA-D227-4823-989D-AB6B4F3CAE5E)\n\n![Deleted](/api/images/c70f56b0-44f3-4e5b-97c7-d06490cf9883)\n\nAlso https://kb.example.org/api/images/14358cba-d227-4823-989d-ab6b4f3cae5e\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 00:36:41.217205+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	t	"Public"	t	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
74685e6a-6c89-4fd6-94bc-4acde064d6a5	2	Internal field notes	Notes that every member may read, corrected since.	f	2026-12-29 00:36:41.241028+00	b440c7ab-23fd-4a81-bb9e-c0c8c1e83f33	f	"Internal"	f	{}	d07d7e69-ec02-4c0e-bb7d-26c59fc0e85b
0a73fa06-8b8f-4147-9911-863760badab0	1	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 00:36:41.24935+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	f	"Admin"	f	{}	\N
0a73fa06-8b8f-4147-9911-863760badab0	2	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 00:36:41.258224+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	f	1	f	{}	\N
9e6617cc-fca7-4acf-b93c-b1fcaace1c9c	1	What the old hand knew	The writer of this article has left the alliance since.	f	2026-12-29 00:36:41.266505+00	a5cb1a39-a714-40ab-9266-9198eb4bea90	f	3	f	{a00712d3-5740-4eb8-8314-662bb6e42f0b}	\N
aa6fc5cb-185a-4bda-a3ed-d85da7f25862	1	Naming ships	How to name a ship, step by step, for new travellers.	f	2026-12-29 00:36:41.275004+00	4295d264-dfd3-49c2-857d-8727a8d76f47	f	0	f	{}	\N
74685e6a-6c89-4fd6-94bc-4acde064d6a5	1	Internal field notes	Notes that every member may read, written long ago.	f	2026-12-29 00:36:41.232842+00	us-east-1:legacy-user	f	"Internal"	f	{}	d07d7e69-ec02-4c0e-bb7d-26c59fc0e85b
\.


--
-- Data for Name: article_votes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.article_votes (article_id, user_id, value, created_at, updated_at) FROM stdin;
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	c0712616-76fe-4ec5-ac63-534958fb8cbc	yes	2026-12-29 00:36:41.282071+00	2026-12-29 00:36:41.282071+00
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	a79847ce-db76-4ea8-a8d0-a6818cf0d81d	no	2026-12-29 00:36:41.290447+00	2026-12-29 00:36:41.290447+00
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	a358f8e5-7770-415e-bc8b-0ce6d0987366	yes	2026-12-29 00:36:41.295431+00	2026-12-29 00:36:41.295431+00
74685e6a-6c89-4fd6-94bc-4acde064d6a5	a79847ce-db76-4ea8-a8d0-a6818cf0d81d	no	2026-12-29 00:36:41.300523+00	2026-12-29 00:36:41.300523+00
0a73fa06-8b8f-4147-9911-863760badab0	5f1f0a3e-1c44-4c0e-9d7a-6b7f3c1d2e4f	yes	2026-12-29 00:36:41.386616+00	2026-12-29 00:36:41.386616+00
\.


--
-- Data for Name: articles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.articles (id, title, content, is_protected, created_at, created_by, updated_at, modified_by, version, is_pinned, visibility, is_verified, tag_ids, thumbnail_image_id) FROM stdin;
59cf00d8-4aa7-4a0d-919a-fef7ef86a536	Portal Guide: 门户 🚀	# Portal guide\n\nBackslash \\\\ and\ttab.\n\n![A map](/api/images/14358CBA-D227-4823-989D-AB6B4F3CAE5E)\n\n![Deleted](/api/images/c70f56b0-44f3-4e5b-97c7-d06490cf9883)\n\nAlso https://kb.example.org/api/images/14358cba-d227-4823-989d-ab6b4f3cae5e\n\n## Step one: go!\n\n[Back](#portal-guide), [again](#step-one-go-2 "The second one"), [council](/?article=00000000-0000-4000-8000-000000000000), `[code](#portal-guide)`.\n\n## Step one: go!\n\nDone.	t	2026-12-29 00:36:41.14509+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	2026-12-29 00:36:41.217205+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	5	t	"Public"	t	{051b2dd1-a145-4a64-a9b3-627a72cf2388,a00712d3-5740-4eb8-8314-662bb6e42f0b,d017c53a-890a-4796-89ac-faeeae77854b}	\N
0a73fa06-8b8f-4147-9911-863760badab0	Council minutes	Only the highest security level reads these minutes.	f	2026-12-29 00:36:41.24935+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	2026-12-29 00:36:41.258224+00	c0712616-76fe-4ec5-ac63-534958fb8cbc	2	f	1	f	{}	\N
9e6617cc-fca7-4acf-b93c-b1fcaace1c9c	What the old hand knew	The writer of this article has left the alliance since.	f	2026-12-29 00:36:41.266505+00	a5cb1a39-a714-40ab-9266-9198eb4bea90	2026-12-29 00:36:41.266505+00	a5cb1a39-a714-40ab-9266-9198eb4bea90	1	f	3	f	{a00712d3-5740-4eb8-8314-662bb6e42f0b}	\N
aa6fc5cb-185a-4bda-a3ed-d85da7f25862	Naming ships	How to name a ship, step by step, for new travellers.	f	2026-12-29 00:36:41.275004+00	4295d264-dfd3-49c2-857d-8727a8d76f47	2026-12-29 00:36:41.275004+00	4295d264-dfd3-49c2-857d-8727a8d76f47	1	f	0	f	{}	\N
74685e6a-6c89-4fd6-94bc-4acde064d6a5	Internal field notes	Notes that every member may read, corrected since.	f	2026-12-29 00:36:41.232842+00	us-east-1:legacy-user	2026-12-29 00:36:41.241028+00	b440c7ab-23fd-4a81-bb9e-c0c8c1e83f33	2	f	"Internal"	f	{}	d07d7e69-ec02-4c0e-bb7d-26c59fc0e85b
\.


--
-- Data for Name: local_users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.local_users (id, username, password_hash, display_name, email, role, is_active, created_at, updated_at, session_version, auth_source, iam_traveller_id, iam_traveller_name, iam_permission, iam_synced_at, security_level) FROM stdin;
c0712616-76fe-4ec5-ac63-534958fb8cbc	vega	scrypt$32768$8$1$4HzsznHdcEgOsquNMh1rxA==$82E4zLv91iM4/BdpKYuRSvWlmGmRzYhylQEVzCCNkYNGQRvT5ykKw4z6zHUGpYhOXy7D1sjY512IxQPR5eACqQ==	Vega	vega@example.org	Moderator	t	2026-12-29 00:36:39.926685+00	2026-12-29 00:36:39.926685+00	1	local	\N	\N	\N	\N	5
a79847ce-db76-4ea8-a8d0-a6818cf0d81d	rigel	scrypt$32768$8$1$ILelqFYDwJan/ilBIU17BQ==$pHGiswDFEDk02yJg9txxHlIKwaUC541jm53TAnqAhqSugHrSVfJnB2bGggoEGq3Xf5chiFPW6HVaKU51ImF3cg==	Rigel	\N	Editor	t	2026-12-29 00:36:40.126284+00	2026-12-29 00:36:40.126284+00	1	local	\N	\N	\N	\N	2
b440c7ab-23fd-4a81-bb9e-c0c8c1e83f33	rigel.two	scrypt$32768$8$1$kvMG63YRY8Npz6lwQ0/0Xw==$9FtcIYPTlte8NtNiYW3O62Y8aNA4lekURjk6XEzzpy4GMd6aGw2vm9o/e8hEpSnUHQ0Tmblr/Or263rvwl5uQQ==	rigel	\N	Editor	t	2026-12-29 00:36:40.302477+00	2026-12-29 00:36:40.302477+00	1	local	\N	\N	\N	\N	1
4295d264-dfd3-49c2-857d-8727a8d76f47	long.name	scrypt$32768$8$1$+yhVhpPMq/iRzymVbNGndQ==$AIKMUxpZY/KTAWKz/26QEKXVW64JRiY2gkirTxGGWjJnsE569l4UyHJcWnbjEcuLxO7FVAnTe1h0QMXQBhrsdQ==	The Extremely Long Traveller Name of the Outer Rim Expedition	\N	Editor	t	2026-12-29 00:36:40.480405+00	2026-12-29 00:36:40.480405+00	1	local	\N	\N	\N	\N	1
a358f8e5-7770-415e-bc8b-0ce6d0987366	idle	scrypt$32768$8$1$B+uBOAxmZBFdzmgnQ8DcEw==$UsOxfUcxv1yMtl4APBAXsMmwcfISRUEr+UXL/pZP0hOIT14PuiZer4d5wQOoLFBEjL7P0R5S5B5xIA3A/uZ6Pw==	Idle One	\N	Editor	f	2026-12-29 00:36:40.827761+00	2026-12-29 00:36:41.325897+00	2	local	\N	\N	\N	\N	0
5f1f0a3e-1c44-4c0e-9d7a-6b7f3c1d2e4f	\N	\N	Rigel	\N	Moderator	t	2026-12-29 00:36:41.385639+00	2026-12-29 00:36:41.385639+00	1	agt_iam	traveller-77	Rigel	SUBADMIN1	2026-12-29 00:36:41.385639+00	4
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (version, name, applied_at) FROM stdin;
1	initial	2026-12-29 00:36:36.122209+00
2	article_revisions	2026-12-29 00:36:36.132026+00
3	article_pinning	2026-12-29 00:36:36.13658+00
4	article_visibility	2026-12-29 00:36:36.140182+00
5	article_verification	2026-12-29 00:36:36.143512+00
6	canonical_tags_expand	2026-12-29 00:36:36.146232+00
7	canonical_tags_contract	2026-12-29 00:36:36.155629+00
8	local_auth	2026-12-29 00:36:36.1588+00
9	admin	2026-12-29 00:36:36.163421+00
10	agt_visibility	2026-12-29 00:36:36.168106+00
11	rename_user_key	2026-12-29 00:36:36.180006+00
12	admin_account	2026-12-29 00:36:36.182354+00
13	backup_limit_settings	2026-12-29 00:36:36.186974+00
14	admin_account_contract	2026-12-29 00:36:36.189089+00
15	settings_table	2026-12-29 00:36:36.19148+00
16	drop_application_settings	2026-12-29 00:36:36.195053+00
17	auth_sessions	2026-12-29 00:36:36.197408+00
18	spec_storage	2026-12-29 00:36:36.202085+00
19	log_settings	2026-12-29 00:36:36.22354+00
20	agt_iam_members	2026-12-29 00:36:36.226008+00
21	member_security_level	2026-12-29 00:36:36.230351+00
22	article_images	2026-12-29 00:36:36.232993+00
23	remember_me	2026-12-29 00:36:36.237981+00
24	upload_uses	2026-12-29 00:36:36.239978+00
25	members_manage_images	2026-12-29 00:36:36.244954+00
26	article_thumbnails	2026-12-29 00:36:36.247002+00
27	article_votes	2026-12-29 00:36:36.249244+00
\.


--
-- Data for Name: settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.settings (key, value, created_at, updated_at) FROM stdin;
site.title	"Field Library"	2026-12-29 00:36:41.337051+00	2026-12-29 00:36:41.337051+00
articles.defaultVisibility	"Internal"	2026-12-29 00:36:41.337051+00	2026-12-29 00:36:41.337051+00
session.rememberMe	true	2026-12-29 00:36:41.337051+00	2026-12-29 00:36:41.337051+00
session.rememberMeDays	14	2026-12-29 00:36:41.337051+00	2026-12-29 00:36:41.337051+00
\.


--
-- Data for Name: tags; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tags (id, name, color, created_at, updated_at) FROM stdin;
051b2dd1-a145-4a64-a9b3-627a72cf2388	Portal	#B5C3B7	2026-12-29 00:36:41.001648+00	2026-12-29 00:36:41.001648+00
d017c53a-890a-4796-89ac-faeeae77854b	Lore	#101040	2026-12-29 00:36:41.008503+00	2026-12-29 00:36:41.008503+00
\.


--
-- Data for Name: upload_uses; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.upload_uses (upload_id, target_type, target_id) FROM stdin;
693ba7cc-ce38-4075-93bb-9b5267ce3531	article	59cf00d8-4aa7-4a0d-919a-fef7ef86a536
14358cba-d227-4823-989d-ab6b4f3cae5e	article	59cf00d8-4aa7-4a0d-919a-fef7ef86a536
d07d7e69-ec02-4c0e-bb7d-26c59fc0e85b	article	74685e6a-6c89-4fd6-94bc-4acde064d6a5
\.


--
-- PostgreSQL database dump complete
--

\unrestrict i0bUpz0y8sOZwuHGRQGvBwmieLafFlF9fWFKHzPbtkeJX4BUg7mQMYw0CwRzsU8

