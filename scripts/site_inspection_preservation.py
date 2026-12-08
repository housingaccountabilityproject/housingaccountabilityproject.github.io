"""Verify the exact approved Amazon Flats and search-label release."""
import json
import hashlib
import subprocess
from functools import lru_cache
import re

RELEASE_BASE = '2986596a080a97ce31222cd4c94a591aea5ec7a6'
REVIEWED = {
    'assets/category-search-data.js': '410099b93a96ed2b88fb991de337b8e1b0ba54ba8329871af044f44c3aed58e8',
    'assets/search-index.js': '0f9ab765e7ad88a3a057f17cd70eaf19065092b37a9d753a0799a6f256602890',
    'assets/search-source-urls.js': '3eeafe43083bf77a9f9efe4c80c504d71a2de8991a84f33efdc4b44972668501',
    'data/category-search.json': 'cc8eac8317737cb8e3965b3fc6a6c63fe151fe798974b83190b90ffff2c08601',
    'data/search-coverage.json': 'fe5838ea15baa6abb39699771e8c14b02e98b0de3c2a08ac6afebcb3d61c9f2f',
    'evidence.html': 'e7c103eb4e4acceed2ff8351ba85337aa54559b42d147f0355b6e2926e512f26',
    'findings.html': 'be295ca0b19290471da693252f337b0b1767076196adf7310bb42fe47a2ef7c2',
    'housing-projects.html': 'b25785e918dccc8d01a9b10aa222442ab41bfc8e39ca36b9481051de248c5864',
    'phoenix/records.html': 'fc01a53a6dce8d48fbb66c917f233e7332fe5131ce6cf8b1b5300e69a6b7f0ed',
    'questions-records.html': 'ffa6292d22146ca87c8358c74d033624375bbec30c07f51b3bdb595de836e135',
    'scripts/build-phoenix-records.py': '3f61558b491885564b6605c1550d1ea8aa3e16775320788a6cb8ece45596727a',
}
VALIDATION_PATHS = {
    'scripts/check-org-search.py',
    'scripts/org_search_preservation.py',
    'scripts/site_inspection_preservation.py',
}

VALIDATION_HASHES = {'scripts/check-org-search.py': '32dfe8575f0ad0df1c602d75d9a2025e44696fd18dfd6d080838c37523fc659e', 'scripts/org_search_preservation.py': 'e7c5e0b1950154ac2bf57f314989dea80309f3ad0cf36acfd1515024edc778cd'}

# Additive Q-016 transition. Historical release pins and entry checks remain intact.
Q016_BASE = 'e98cfb39700043e17631396b40c5acbb97abf6dd'
Q016_CONTENT = '8c274c5d221e100e2c4eaba80ccb1786cae9a7d2'
Q016_TREE = '41fc775af7d9631b5888c9dfdbd77b85b0cee4a1'
Q016_MANIFEST = '_data/fqv_q016_transition.json'
Q016_FILES = frozenset(('evidence.html', 'questions-records.html',
    'data/category-search.json', 'data/search-coverage.json',
    'assets/category-search-data.js', 'assets/search-index.js', 'assets/search-source-urls.js'))
Q016_PROFILES = (
    frozenset(('scripts/site_inspection_preservation.py',)),
    frozenset(('scripts/site_inspection_preservation.py', '.github/workflows/phoenix-records-qa.yml')),
    frozenset(('scripts/site_inspection_preservation.py', '.github/workflows/phoenix-records-qa.yml',
        '.github/workflows/reader-tools-qa.yml', '.github/reader-qa/q016.mjs',
        '.github/reader-qa/expectations-q016.json')),
)

R5_BASE = 'ff21cdb3aaa48574be90f2ed40c1ed2569bd6cb8'
R5_CONTENT = '7daae0fde8319e95ad01a5cc17938820c33c9587'
R5_TREE = 'c851b2605539e5046a0c9da3924cf3a374540a0e'
R5_SEAL = '_data/project_cards_r5_validation.txt'
R5_VALIDATION = {
    '.github/reader-qa/project-cards-r5.json', '.github/reader-qa/project-cards-r5.mjs',
    '.github/reader-qa/project-cards-pdf.py', '.github/reader-qa/project-cards-q016.py',
    '.github/workflows/reader-tools-qa.yml', 'scripts/check-phoenix-records.py',
    'scripts/test-phoenix-index.mjs', 'scripts/test-approved-site-design.mjs',
    'scripts/test-list-browser.mjs', 'scripts/test-search.cjs', 'scripts/test-city-reader-journeys.mjs',
    'scripts/site_inspection_preservation.py',
}


BOND_BASE = '3aec484787d675921d7e74f91a135c281eb54f0f'
BOND_CONTENT = 'fc55ead381b9a2e4b766f49cb672c4ac79c7a586'
BOND_TREE = '661ddb20fae0a6d44408a74a7c52e32e273cbdb9'
BOND_VALIDATION = (
    '.github/reader-qa/pima-bond.mjs',
    '.github/reader-qa/project-cards-q016.py',
    '.github/workflows/reader-tools-qa.yml',
    'scripts/check-list-baseline.py',
    'scripts/check-org-search.py',
    'scripts/check-reader-data.py',
    'scripts/check-regional-editions.py',
    'scripts/check-source-crosswalk.py',
    'scripts/reader-browser-test.mjs',
    'scripts/site_inspection_preservation.py',
    'scripts/test-category-search.cjs',
    'scripts/test-fragment-navigation.mjs',
    'scripts/test-list-browser.mjs',
    'scripts/test-portable-print.mjs',
    'scripts/test-research-updates.mjs',
    'scripts/test-review-print.mjs',
    'scripts/test-search.cjs',
)
BOND_VALIDATION_DIGEST = '69de96d2c00af4a6ee376c11f7dacb84882a8ff8eaf61ad490f81bce05a0cd97'


CONTACT_BASE = '7ff2034ff996c45a9e565bd4ea95bfc1415f646b'
CONTACT_GUARD = 'scripts/site_inspection_preservation.py'
CONTACT_PINS = {
    'contact.html': 'd08cd344b52674533866b429aabef7cf7eb89cc6cf9d1d498c845ae0edf93536',
    'assets/search-index.js': 'd9dcf2894e44e3aa226df703107ed36b01137c77d879dcdd6f822a830ad4c1f4',
    '.github/workflows/phoenix-records-qa.yml': '88dc18599fecb8eedb7f018dd8fba752e5aa45e82454701afc4a9edd3ea8fa96',
    '.github/reader-qa/project-cards-q016.py': '82d274eb28eff5fbd032dc1eb9d42d8803119a88bfbb4c2c9ef0f8df0e99c733',
}
CONTACT_GUARD_DIGEST = 'd434a0f5f7fa29ef4725bf624434df9aea6d93dd1b90e886224fa65744f45d33'


HAMC_BASE = '3e1bfae616399a1786f9c8c946b5f266d9c3e369'
HAMC_PAGE = 'phoenix/housing-help.html'
HAMC_PAGE_DIGEST = 'a0de146c710819a069e67105960be5ec02a3cf5d243f209590acb5ed02186007'
HAMC_GUARD_DIGEST = '364471abbd0731257a20ae899857a64c280ad93d73b19f1f2837ccabd1b27f3c'


CORRECTIONS_BASE = '2f5d4ce5055c1e6fdc0f63984013611da2995286'
CORRECTIONS_PINS = {
    'research-updates.html': '9f1eee2be0f2977092f8333ac2f3002b7924ae1199c5fc17faa7cf12a0a254d3',
    'assets/search-index.js': '1057d1189c1c12496a12dc722f71c0e1412a50bd1010841a9faa723e92df3060',
    'scripts/build-research-updates.py': '6c22820acf705bd1e400b9eb7e54206adbad3f76f76f1a7228a2ab03fa925992',
    '.github/reader-qa/project-cards-q016.py': '36fdfe8a021f066140458c4337000bf28d7e0b19ab40a70e968a3963dcedafa1',
}
CORRECTIONS_GUARD_DIGEST = '301cfa3448df1cb310615f5fe06bcb41e797f00908e07a70fde88e9efa957e2c'


SESSION_SEARCH_BASE = '56e6c114091121c1c7a26b31fa662015a56acb31'
SESSION_SEARCH_PINS = {
    'assets/category-search-coverage.js': '8e53c56a581518474c031e9defdeecdee1e764b30999ad312650ac9becb9dd08',
    '.github/workflows/phoenix-records-qa.yml': '01fc338bdf1e4add55d03ad881ee866332acbc8a818cf6ba7d1e11d5a6140cfb',
    '.github/workflows/research-center-qa.yml': '9ac06861f9e5cc58d835e914dcf8a5533a90e9d8a242ffed1b70d7647a6480c9',
    'scripts/test-search.cjs': '694956aac7b50fbcf6b538b0b7c2b1950b2b7506561c3aab5adb0159494a4f03',
    'assets/search-index.js': '2e2dca770c74067b99a24b8771b5f759da1ca666476872a1938977e005747557',
    'data/search-coverage.json': '2dedef293d63648a48a211f134edf20bb5aaac0d65a995ebc84970c0b32b8cc0',
    'scripts/build-reader-data.py': '20178bcf6548a08bf340ad533da69e58dc32c24088e6795989a18217738a8214',
    '.github/workflows/reader-tools-qa.yml': '6ef2ad69eb048c4bbb43eb66b793c7d063cf0ea5db9355f434ceb0df6ed4321e',
    '.github/reader-qa/project-cards-q016.py': '5bcd1a5fb56255eccb8467ee1196429ffb579d4afe9c0e865472c08116673efe',
    '.github/reader-qa/tucson-session.json': '8434a2a6cb41d5e3d640db34170262736db086da644da45d89f393bca233a378',
    '.github/reader-qa/tucson-session.mjs': 'ae714a3501e7dfec5517dafe5e23b0dd582955750b5e4d8808e4dcdea440ff45',
}
SESSION_SEARCH_GUARD_DIGEST = '0403d1d72b19f1bff99fd03b282f529890a77092581d8130ca8b4fc84f532c17'


# Exact, non-deploying PR35 diagnostic successor. Keep historical pins intact.
PR35_A4_BASE = '65c92cfb91a90bb78844784c349112f78642d433'
PR35_A4_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '79be60eab6bc2ce1dfc409c2bb9eeb7ab9a1d17658df5ed742a23797d535a351',
    '.github/reader-qa/pr35-current-a4.mjs': 'a151aff04d46b8476f8af02fca0ccab2bba858c4e1da308026ffba6f29400f51',
    '.github/workflows/phoenix-records-qa.yml': '61505ab964f95b6df23e0f8b6c68767ee853499d9366dd2d9ea020784ca48b50',
    '.github/workflows/reader-tools-qa.yml': 'cd4ff4ec17b307aab909b7a8956adbe6d311a407e0717fba81224d74187817d9',
    '.github/workflows/research-center-qa.yml': '0daf5011e1de76407f1062f6312893353bebf3a4bfd7c6998d1ff1dfc1ab392d',
}
PR35_A4_GUARD_DIGEST = 'faa447d49503723a866dc288703bf355b32b71c6cec60095f66bbe498622654e'


# Exact print-only repair after the retained PR35 diagnostic revision.
PR35_A4_REPAIR_BASE = '56af176e8d24b3fa24661d5be4045a92b052b9ce'
PR35_A4_REPAIR_PINS = {
    'assets/search-print.css': 'd65ef46d6cf9ea8f3371b43843842c3b0603501900e691f39f6f79b9bb018c53',
    '.github/reader-qa/pr35-current-a4.json': 'fe9bf36ee295ec5d4827d0d40a32cdf9386c2fccbe4bd859cf1c67035b470210',
}
PR35_A4_REPAIR_GUARD_DIGEST = 'bc62e51be03bea6f11614f63c52e65e9c557b6ff9ffa19bf230d21d595f04ccf'


# Exact test-only en-dash wrapping correction after the approved A4 repair.
PR35_Q016_WRAP_BASE = 'ec409f6b5197bf983da51fff8f4f8fc2643dbf71'
PR35_Q016_WRAP_PINS = {
    '.github/reader-qa/q016.mjs': 'd6766c91d41c091ea1da1a608ba238e4b7509f72cbbdafc50f81505c0cee9252',
    '.github/reader-qa/project-cards-q016.py': '8311117266f9d57bd91c30531b6fd2e171e4869e7728d0dc14983fd08236352d',
}
PR35_Q016_WRAP_GUARD_DIGEST = 'aa193c7cbcbcb6ef4ec1a7417a8d9e035ac9b73b3d9be92b249e72c202dd01ef'


# Exact post-cutoff HAMC successor. Historical checks still use sealed bytes.
HAMC_CUTOFF_BASE = 'cef72ddb5f7ab9ad8eb2a224c7bcf55a359a51f7'
HAMC_CUTOFF_PINS = {
    'assets/category-search-data.js': '226ca9dca4d0a62fc55a08a0c88a2dbfe6ec449228fe669e73164a43731323a7',
    'data/category-search.json': '650de431d6644a1918e2859790dc545b4a69d8c5dd6f8196c6ae34e22278a28c',
    'data/phoenix-records.json': '5f108415b2416c7b081bc79b884b9e07a8b00f3f37ddcf65cc4863272ccd5ecd',
    'phoenix/housing-help.html': 'e4c197770d3fd563d0ee1f982f6dc2e733096791dbc06f8bac6397a8ff5deaf0',
    'phoenix/index.html': '72ff6be10d2a5a5c645ff7e3cf6884ff9205b07b497db3ed49a01aebc6feaae6',
    'phoenix/records.html': '9017debdec80fef8f3752955d320850ccad6b4aeacffbc6dbce8b773ca216d0f',
}
HAMC_CUTOFF_Q016_ADAPTER = '.github/reader-qa/project-cards-q016.py'
HAMC_CUTOFF_Q016_DIGEST = 'b4d0f71a5312ba950bd4f00f0c3c86894e184e1d38bc77549a94daac675585dc'
HAMC_CUTOFF_QA_PINS = {
    '.github/workflows/reader-tools-qa.yml': 'dbe07a8acde207b2a0017900eb702024892ee0b5ee3a529080fb4187c04129af',
    '.github/reader-qa/hamc-cutoff.mjs': 'c14fb9d9c9ba23447d1529e34d44f89bbcbaa2df5e8940ffb1ff373b6506e76f',
    'scripts/reader-browser-test.mjs': '3b219d884a0fde78c27bf812734848c219fab85399387904e072b459d775bc11',
}
HAMC_CUTOFF_GUARD_DIGEST = '324f575d78864c5d4b25571d33a5df01ba3134ab59d02fc40f3c83ca7c6cc818'


# Verify this exact reader upgrade before replaying the deployed HAMC transition.
READER_UPGRADE_BASE = '1037bd7a27f3951255163371eb2723d62ce0a501'
READER_UPGRADE_PINS = {
    ".github/reader-qa/reader-upgrade-search.mjs": "3097bcb45f7fb3739b5a18f09e59133c825cc759dff144fd992b4945b9fa70bb",
    ".github/workflows/reader-tools-qa.yml": "d86c4c5beba22d2cedb01124f3c7026f9b061cc10e89191bdd29d0157c52ff4b",
    ".github/workflows/phoenix-records-qa.yml": "b1b696f62d685b5297f7d9e4a40aa248f4a7698febab8ee34f855f22e006bc21",
    "assets/category-search-core.js": "daf60459a7d55c88eb4d4348c8746e42e54b20300d903c7d5f3fb53eb1a63863",
    "assets/category-search.css": "dc74426a91b264dbaebb4fd3705b073460ed7d8086a49675f667a5a7de3fa1ad",
    "assets/category-search.js": "c228327671367f88237e3b7662c39f7205d40e5edb62064e9fe1339e4b6a4662",
    "phoenix/search.html": "64279a6c49d5bb7ac3a45b3b83b31f1fe760c06e68cc9dfed735a695ce956bc0",
    "search.html": "ffc9e1ac4970deeeb8d30459abc86291792890395ce54f6336b067b89bb01482",
    "scripts/build-regional-editions.py": "42f481e57c17a67be36ae6527b521d42effb40b632e914088fe1325c5f540fb0",
    "library.html": "579b5aa4f63fa8e5f89c7b4c897e3c3637ec8d668f3a86a389cf76bc9bc0afac",
    ".github/reader-qa/reader-upgrade-library.mjs": "4fd7239f3d63a5666e9c7b38260e06636f143cce789a8e2e8966188156ba16b4",
    "hud-coc-funding-court-tracker.html": "181eb34533cbf1d6874b204490533fe498bfed53140ab947f6c022ed02d31ec5",
    ".github/reader-qa/reader-upgrade-tracker.mjs": "b33ee38ad0673b9363c708ec47121d80544951825c67914cd51821fc3178900a",
    "housing-projects.html": "aa284952e928be15dd7151b1447fee7e3dfbd85d2535c57c9381b50882ff1299",
    ".github/reader-qa/reader-upgrade-catalogs.mjs": "c3462a93284374e26093d7f4e532459d414c84bee23c51942e0f049d3d65500d",
    "scripts/build-phoenix-connections.py": "2b0d6cae825513ac648dd18614cc8a6d1cd87a482265a002b6745b45a26df44f",
    "phoenix/projects.html": "e65d3d4b5612ff95e1f80dec39a29d1504bf6d7f9d20f82cc50f8a63fda74748"
}
READER_UPGRADE_GUARD_DIGEST = 'd87565e47e3c572d20817a9e420a2def4b2db6cd92292cff90a7ba83ba1f28b2'



DEC02_PHX_BASE = '165b95b20ff2f0834f1489c58675e47b728aee4e'
DEC02_PHX_PINS = {
    '.github/reader-qa/project-cards-q016.py': 'cc06c1e8286415be23fb60659e75b2e9fe255b432b3339a38f1e2f1155faa3b4',
    'phoenix/housing-help.html': '369c43d0000c4c78019201d604ebd9a8271e6a002ca61bef39db17ca41dc5d36',
    'archive-phoenix.html': 'a5d23b5c6693dfee7308e309ab950ab67dd417a97ab0666cc6e6244b096da810',
    'scripts/check-regional-editions.py': 'e10770faddbbf407ecd18a17994b686523fef1b6364ad200120b90166d6b9a91',
    'assets/category-search-data.js': '35edbac1a9371af1e6ec134d023cfd4808df817a1487c8107b485d1ccfc26353',
    'data/category-search.json': '5888b717f87f4a80657649c4e7e11575522c2c35125c664ef2277f6ec5994ad0',
    'scripts/test-category-search.cjs': '062c86f3c04beb38b2bfa23b30fdd707cf77512607ab5084dff6b60d376fb7c3',
}
DEC02_PHX_GUARD_DIGEST = 'd2d4c6c42468dc8f858fce26994c3e3d69b1aeab38badc71b59c59763cd23935'


AUDIT_SEARCH_BASE = '3b92b740fdcd8aeb952bfb8ab20de7bb174092d8'
AUDIT_SEARCH_PINS = {
    '.github/reader-qa/reader-upgrade-search.mjs': '80de723b5abac78cefffc013d88a946eb794ef156f36e17a7d5854911a239152',
    'assets/category-link-targets.js': 'a9980b75fd726507a81eaa7ebeaf0a862a11f3424a2b762ca8572187d5aecbb3',
    'assets/category-search-card.js': '1d958270f0fc326a34686296fde0d8ed91915f1832e6905c7d5ccd278ede6977',
    'assets/category-search.js': '0e085824149c77213f50a2ad6083b323edec465831522dfd81f243586cdf2c44',
    'phoenix/search.html': 'e425d64e1fe095b277d498ab2b57819664af9b07e378a4a3939750719ad89bdc',
    'reports/tucson-housing-funding-outcomes-2026.html': '220c1959bdc5e568766ffc9c13ddcabf73c0a6407ce36c99d1696c2f08f64042',
    'scripts/build-search-source-urls.py': '97be4e8df43678b0cfd95a4bc9ac089c86099879cb2bd7c5a9ced6e5358b3296',
    'scripts/test-regional-editions.mjs': '5b84368e944386c4102ffb0b289b8cedd7f8ec71ae90035f12527103487e39ec',
    'search.html': '516ba19230ecf804c2106c58566a1d053f455961549414deff307af9ec3f797d',
}
AUDIT_SEARCH_GUARD_DIGEST = 'ad5383585d64cdd913494b1af75d9e1ac3c0e36d6b240ba787a868aee43017b4'


# Additive Atom restart. All historical publication and migration pins remain
# unchanged; this exact successor admits one reviewed Phoenix summary only.
ATOM_FEED_BASE = '3fdeb93a113b93c4bd866238da0e4a5a9ebb8ccc'
ATOM_FEED_ID = 'https://housingaccountabilityproject.org/phoenix/housing-help.html#phoenix-hcv-payment-standards-2027'
ATOM_FEED_UPDATED = '2026-12-02T22:28:14-07:00'
ATOM_FEED_OLD_UPDATED = '2026-11-10T10:24:54-07:00'
ATOM_FEED_OLD_SHA256 = 'e7fd890dd59417fb9e77f4511baaa553a5ca690a10029b74ba82a8995780db67'
ATOM_FEED_SUMMARY = 'HAP added Phoenix’s Housing Choice Voucher payment standards effective January 1, 2027, with links to the City’s ZIP-code and bedroom-size tables. The standards help determine the maximum subsidy; they do not establish a household’s actual subsidy or rent, or show that a waitlist is open.'
ATOM_FEED_SOURCE_LINKS = (
    'https://www.phoenix.gov/content/dam/phoenix/housingsite/documents/section8/HCV_Payment_Standards_Jan2027.pdf',
    'https://www.phoenix.gov/administration/departments/housing/section-8-housing/section-8-tenants/payment-standards.html',
)
ATOM_FEED_PINS = {
    '.github/workflows/phoenix-records-qa.yml': '5c4278996022479af6231724369745f53f8030df3c6ca409a29d5fcb3c6ff29d',
    '.github/workflows/research-center-qa.yml': '7eb647799a4978921989d62fe227d87e02d59034a847882894f0cd2c9c1fa41a',
    'data/feed-editorial.json': 'b98a129f4e5c05df2d1d8aff0a635aef594bdbdcf5b1c0fb1831fe136f488b5f',
    'feed.xml': 'd5c985e90118ecce38d52b79508f467b673174609544e3a560072604cc425b5f',
    'scripts/build-reader-data.py': 'd52ee14165f5376bf7c0ba810b20f73b1a85924e8cdaba12445dd2922f05abfe',
    'scripts/build-research-updates.py': 'e072b3e5e32311406961f4fa30e92c474c543ac6839d92d96f84a8bf19c15a66',
    'scripts/check-org-search.py': '8f10bffa7cbd0159df5ebfaa5faed2e8740b37a6df74a0a15ca41f1c682cafdb',
    'scripts/check-reader-data.py': 'abf58fa25cb111444922c76afe2778bd9108ac6cac308233b0f0b7d11a18c3da',
    'scripts/check-regional-editions.py': 'bf9fecb25f016be709df482c66789245e956c1b9865b7e9a8c8a3c5f4d86aa92',
    'scripts/test-search-data.py': '775719d12e5789d12d991d2dde3cd99efbf4383f16b4aacf6bed56d1537247f2',
}
ATOM_FEED_GUARD_DIGEST = 'c59fdfe995e132211d69f86b2a1f5a31ff7f4e390bf4c8bf927302b6fa5ec002'


# Exact alternate-link-only successor. IDs and publication history remain frozen.
ATOM_ALTERNATE_BASE = '4eb31e7a163a8f1b559ed9731baceac1040551cf'
ATOM_ALTERNATE_LINKS = (
    ('https://housingaccountabilityproject.github.io/research-updates.html#src-100-citation-correction',
     'https://housingaccountabilityproject.github.io/research-updates.html#src-100-citation-correction',
     'https://housingaccountabilityproject.org/research-updates.html#src-100-citation-correction'),
    ('https://housingaccountabilityproject.github.io/phoenix/index.html#project-counts-and-shelter-funding',
     'https://housingaccountabilityproject.github.io/phoenix/index.html#project-counts-and-shelter-funding',
     'https://housingaccountabilityproject.org/phoenix/index.html#project-counts-and-shelter-funding'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#craycroft-council-vote-2026-11-09',
     'https://housingaccountabilityproject.github.io/research-updates.html#craycroft-council-vote-2026-11-09',
     'https://housingaccountabilityproject.org/research-updates.html#craycroft-council-vote-2026-11-09'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#county-housing-funding-2026-11-08',
     'https://housingaccountabilityproject.github.io/research-updates.html#county-housing-funding-2026-11-08',
     'https://housingaccountabilityproject.org/research-updates.html#county-housing-funding-2026-11-08'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#upcoming-housing-measures-2026-11-07',
     'https://housingaccountabilityproject.github.io/research-updates.html#upcoming-housing-measures-2026-11-07',
     'https://housingaccountabilityproject.org/research-updates.html#upcoming-housing-measures-2026-11-07'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#payments-projects-outcomes-2026-11-07',
     'https://housingaccountabilityproject.github.io/research-updates.html#payments-projects-outcomes-2026-11-07',
     'https://housingaccountabilityproject.org/research-updates.html#payments-projects-outcomes-2026-11-07'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#records-clarified-2026-11-07',
     'https://housingaccountabilityproject.github.io/research-updates.html#records-clarified-2026-11-07',
     'https://housingaccountabilityproject.org/research-updates.html#records-clarified-2026-11-07'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#housing-questions-2026-11-06',
     'https://housingaccountabilityproject.github.io/research-updates.html#housing-questions-2026-11-06',
     'https://housingaccountabilityproject.org/research-updates.html#housing-questions-2026-11-06'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#housing-plans-2026-11-05-0839',
     'https://housingaccountabilityproject.github.io/research-updates.html#housing-plans-2026-11-05-0839',
     'https://housingaccountabilityproject.org/research-updates.html#housing-plans-2026-11-05-0839'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#county-housing-fy27-q1-2026-11-06',
     'https://housingaccountabilityproject.github.io/research-updates.html#county-housing-fy27-q1-2026-11-06',
     'https://housingaccountabilityproject.org/research-updates.html#county-housing-fy27-q1-2026-11-06'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#audit-corrections-2026-11-06',
     'https://housingaccountabilityproject.github.io/research-updates.html#audit-corrections-2026-11-06',
     'https://housingaccountabilityproject.org/research-updates.html#audit-corrections-2026-11-06'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#privacy-correction-2026-11-06',
     'https://housingaccountabilityproject.github.io/research-updates.html#privacy-correction-2026-11-06',
     'https://housingaccountabilityproject.org/research-updates.html#privacy-correction-2026-11-06'),
    ('https://housingaccountabilityproject.github.io/research-updates.html#cdbg-review-2026-11-06',
     'https://housingaccountabilityproject.github.io/research-updates.html#cdbg-review-2026-11-06',
     'https://housingaccountabilityproject.org/research-updates.html#cdbg-review-2026-11-06'),
)
ATOM_ALTERNATE_PINS = {
    'feed.xml': '8361760bf3042d44ce3fe90781b53da814fdcce844d1c47de31be11f98f40cbe',
    'scripts/build-reader-data.py': 'd468abe5010321114c06db333ec00ac3f7b09aac34bfee99d2f4fe454ea5a420',
}
ATOM_ALTERNATE_GUARD_DIGEST = '18b447dac498c2a28a902970736bdcce52054123397b6541e7d62424baaf199a'


def atom_alternate_predecessor_bytes(root, content=None):
    """Reverse only the thirteen reviewed alternate hrefs to the exact old feed.

    The stable ID sequence and independently pinned whole-feed digest preserve
    every other byte, including dates, content links, feed links and Phoenix.
    This pure check also runs in archive-growth fixtures without Git metadata.
    """
    from lxml import etree
    body = (root / 'feed.xml').read_bytes() if content is None else content
    feed = etree.fromstring(body)
    ns = {'a': 'http://www.w3.org/2005/Atom'}
    entries = feed.findall('a:entry', ns)
    expected_ids = [ATOM_FEED_ID] + [item[0] for item in ATOM_ALTERNATE_LINKS]
    assert [entry.findtext('a:id', namespaces=ns) for entry in entries] == expected_ids, 'Atom entry IDs added, missing, duplicated or reordered'
    for entry, (entry_id, old_url, new_url) in zip(entries[1:], ATOM_ALTERNATE_LINKS):
        assert entry.findtext('a:id', namespaces=ns) == entry_id, ('Wrong Atom alternate-link entry', entry_id)
        links = entry.findall('a:link', ns)
        assert len(links) == 1 and links[0].attrib == {'href': new_url, 'rel': 'alternate'}, ('Unexpected Atom alternate destination', entry_id)
        links[0].set('href', old_url)
    predecessor = etree.tostring(feed, encoding='utf-8', xml_declaration=True, pretty_print=True)
    assert hashlib.sha256(predecessor).hexdigest() == ATOM_FEED_PINS['feed.xml'], 'Reversing only approved alternate links did not recover the exact baseline feed'
    assert hashlib.sha256(body).hexdigest() == ATOM_ALTERNATE_PINS['feed.xml'], 'Unreviewed Atom alternate-link bytes'
    return predecessor


def atom_feed_legacy_bytes(root, content=None):
    """Validate the one explicit entry, then recover every old feed byte.

    This uses the independently frozen pre-restart feed digest, so it also works
    in archive-growth fixtures without a Git directory. A current output is never
    used to replace the historical expectation.
    """
    from lxml import etree, html
    body = atom_alternate_predecessor_bytes(root, content)
    feed = etree.fromstring(body)
    ns = {'a': 'http://www.w3.org/2005/Atom'}
    entries = feed.findall('a:entry', ns)
    assert len(entries) == 14, 'Atom restart needs exactly thirteen old entries and one new entry'
    selected = [entry for entry in entries if entry.findtext('a:id', namespaces=ns) == ATOM_FEED_ID]
    assert len(selected) == 1 and entries[0] is selected[0], 'Wrong or duplicate Atom launch entry'
    entry = selected[0]
    assert [etree.QName(node).localname for node in entry] == ['id', 'title', 'link', 'updated', 'content']
    assert entry.attrib == {} and all(node.attrib == {} for node in entry[:2])
    assert entry.findtext('a:title', namespaces=ns) == 'Phoenix voucher payment standards for January 2027'
    assert entry.find('a:link', ns).attrib == {'href': ATOM_FEED_ID, 'rel': 'alternate'}
    assert entry.findtext('a:updated', namespaces=ns) == ATOM_FEED_UPDATED
    assert entry.find('a:updated', ns).attrib == {}
    assert entry.find('a:content', ns).attrib == {'type': 'html'}
    article = html.fromstring(entry.findtext('a:content', namespaces=ns))
    assert article.tag == 'article' and article.attrib == {}
    paragraphs = list(article)
    assert len(paragraphs) == 5 and all(node.tag == 'p' for node in paragraphs)
    assert paragraphs[0].attrib == {'class': 'meta'}
    assert paragraphs[0].text_content() == 'Phoenix & Maricopa County · Original HAP public date: 2026-12-02.'
    assert paragraphs[1].attrib == {} and len(paragraphs[1]) == 0
    assert paragraphs[1].text_content() == ATOM_FEED_SUMMARY
    expected_links = (ATOM_FEED_ID,) + ATOM_FEED_SOURCE_LINKS
    assert article.xpath('.//a/@href') == list(expected_links)
    expected_labels = ('Read the HAP update', 'Open the January 2027 payment standards (PDF)', 'See both 2026 and 2027 tables')
    for paragraph, target, label in zip(paragraphs[2:], expected_links, expected_labels):
        assert paragraph.attrib == {} and len(paragraph) == 1
        anchor = paragraph[0]
        assert anchor.tag == 'a' and anchor.attrib == {'href': target}
        assert anchor.text == label and len(anchor) == 0 and anchor.tail is None
    assert feed.findtext('a:updated', namespaces=ns) == ATOM_FEED_UPDATED
    # Removing only the new entry and restoring only feed-level updated must
    # recreate the complete historical XML, not merely matching selected fields.
    feed.remove(entry)
    feed.find('a:updated', ns).text = ATOM_FEED_OLD_UPDATED
    legacy = etree.tostring(feed, encoding='utf-8', xml_declaration=True, pretty_print=True)
    assert hashlib.sha256(legacy).hexdigest() == ATOM_FEED_OLD_SHA256, 'Historical Atom bytes changed'
    return legacy


def verify_atom_feed(root):
    import json
    from lxml import html
    atom_feed_legacy_bytes(root)
    for name in ('feed.xml', 'data/feed-editorial.json'):
        content = atom_alternate_predecessor_bytes(root) if name == 'feed.xml' else (root / name).read_bytes()
        assert hashlib.sha256(content).hexdigest() == ATOM_FEED_PINS[name], ('Unreviewed Atom entry metadata or bytes', name)
    metadata = json.loads((root / 'data/feed-editorial.json').read_text())
    assert metadata['version'] == 1 and len(metadata['entries']) == 1
    item = metadata['entries'][0]
    assert item['history_key'] == 'phoenix-hcv-payment-standards-2027'
    assert item['history_key'] != item['reader_url'] and item['id'] == item['reader_url'] == ATOM_FEED_ID
    assert item['original_public_date'] == '2026-12-02' and 'published' not in item
    source = html.parse(str(root / 'phoenix/housing-help.html'))
    block = source.xpath('//*[@id="phoenix-hcv-payment-standards-2027"]')
    assert len(block) == 1 and block[0].xpath('.//a/@href') == list(ATOM_FEED_SOURCE_LINKS), 'Selected Atom source/bookmark changed'
    return True


PR35_S07_BASE = '1a976a6cd91bbd9912890302ddca952e974a0a8e'
PR35_S07_PINS = {
    ".github/reader-qa/project-cards-q016.py": "b0f133e073a7d65a818680f57b71de1843c09b9c2a0e261ca4a624b6c8384820",
    "assets/category-search-data.js": "7142c6ca52e1c5aa362f94492af3e8fe0de308f52430f0e635b8863f4ff438bf",
    "data/category-search.json": "37ad3f18c091b907bcbba65760f753e53e30de7d07d829a69ff105e325eac23d",
    "data/phoenix-records.json": "c8d82f1b7531b6f407d01a63abb1d37b0ae0cfaaad709aac25bb6bf8c644e399",
    "phoenix/index.html": "c3f7f2074919ad47254f863ff95d91a16e6cc761c041b0fac3ef2ece81c23a7c",
    "phoenix/records.html": "56c39dbafbf10c8af3d1928d7c94c61865ad1190849410ea58e9ef769cabe472"
}
PR35_S07_GUARD_DIGEST = 'f6807e66b4daddd25117b6793133564672152e1741699b24f95644acebc25d62'

PR35_S07_DATE_BASE = '9572ee4ac0d19c601be8370ba8e78402c00b462d'
PR35_S07_DATE_PINS = {
    '.github/reader-qa/project-cards-q016.py': '749a01db77dcd61247d022106ac15bcb566c7dcd0f8c564dacbdcf0893936228',
    'assets/category-search-data.js': 'c0da8008ff8ad55807fcae0646bf3909db88349d05ad65af8c4c7e298f458c9f',
    'data/category-search.json': '9b37bf584cee1193a5000c50fe597e7c65ada7d96c25c195bc94c7e3e2031efb',
    'data/funding-periods.json': '4a2854db6d6a227e9a727b111d42c9b14ac48e83cee042ba747f6a5b3db37b92',
    'scripts/site-smoke-test.mjs': '74d14101dcc161e68745bdf7259c6e4e4c4eacd52a71697fdb8e36a0f63bc356',
}
PR35_S07_DATE_GUARD_DIGEST = '86a55924735e319d6cfa188777b99109bad620b897fdae425cd0f55d69edcecb'


def pr35_release_transition(root, base, pins, guard_name, guard_digest, successor=None, added=()):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', base, 'HEAD')
    revisions = [base]
    if successor is not None:
        git('merge-base', '--is-ancestor', successor, 'HEAD')
        revisions.append(successor)
    expected = pins.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only', *revisions, '--').decode().splitlines())
    assert changed == expected, ('Unexpected PR35 release paths', base, sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    expected_summary = ''.join(f' create mode 100644 {name}\n' for name in sorted(added)).encode()
    assert git('diff', '--summary', *revisions, '--') == expected_summary, ('Unexpected PR35 release file modes', base)
    for name, expected_digest in (pins | {CONTACT_GUARD: guard_digest}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = path.read_bytes() if successor is None else git('show', successor + ':' + name)
        if name == CONTACT_GUARD:
            literal = f"{guard_name} = '{expected_digest}'".encode()
            assert content.count(literal) == 1, name
            content = content.replace(literal, f"{guard_name} = '<reviewed>'".encode(), 1)
        assert hashlib.sha256(content).hexdigest() == expected_digest, ('Unreviewed PR35 release bytes', base, name)
    return changed


@lru_cache(maxsize=1)
def pr35_s07_date_transition(root):
    pr35_h07_transition(root)
    return pr35_release_transition(root, PR35_S07_DATE_BASE, PR35_S07_DATE_PINS,
                                   'PR35_S07_DATE_GUARD_DIGEST', PR35_S07_DATE_GUARD_DIGEST,
                                   successor=PR35_H07_BASE)


def pr35_s07_date_predecessor(root, name):
    if name in pr35_s07_date_transition(root):
        return subprocess.check_output(['git', 'show', PR35_S07_DATE_BASE + ':' + name], cwd=root)
    return pr35_h07_predecessor(root, name)


PR35_H07_BASE = '9ad043cf0e1511753805f9b794307638864cc94d'
PR35_H07_PINS = {
    '.github/reader-qa/pr35-current-a4.json': 'd5e90e157fb055973c067f1e45c664af8a204be0d3a842b0ae44618c6d009d0a',
    '.github/reader-qa/project-cards-q016.py': '2995f77b7d94ed46e36ff65c5eb6369510c0fcd9f9645678706000befcfe49c5',
    'assets/search-index.js': '99f62cfeb5258895794964f1eac996ea9d3df6d4c7dfbb02f39680af7aac61a2',
    'data/search-coverage.json': '743096cf11c011ce4a88f24990b035a272c2f103ce11213b78daea7b03ea1cf6',
    'research-updates.html': '47ffb487de8bf11fd6f2c9af76f994f857c94256917ab84ee7b2526405418ae3',
    'scripts/build-research-updates.py': 'a6c465ae06d65bf4a05c15bfec549a3a75b35095ec20aacaa0e26fc601c9df11',
}
PR35_H07_GUARD_DIGEST = '59aab570323079ffbb045e40f2b805130928e3c5815188ef2a7ca6fbb5e3f422'


@lru_cache(maxsize=1)
def pr35_h07_transition(root):
    master_lease_transition(root)
    return pr35_release_transition(root, PR35_H07_BASE, PR35_H07_PINS,
                                   'PR35_H07_GUARD_DIGEST', PR35_H07_GUARD_DIGEST,
                                   successor=MASTER_LEASE_BASE)


def pr35_h07_predecessor(root, name):
    if name in pr35_h07_transition(root):
        return subprocess.check_output(['git', 'show', PR35_H07_BASE + ':' + name], cwd=root)
    return master_lease_predecessor(root, name)


MASTER_LEASE_BASE = 'ca8c29c6f6e53fd4ab8f0db6935057461e465280'
MASTER_LEASE_PINS = {
    'scripts/test-list-browser.mjs': '898485283e8f0ce9658471c73d0513b36521af616e01df49ad13fe3cc83a6979',
    '.github/reader-qa/project-cards-q016.py': '6aeed464e9652d480daf4b0d709155e5ccb1ef5b85330f5d3bb432577c44c60c',
    'archive-phoenix.html': '04ad0f87eac5b820ae5a344aa0a7e407d4a6541b31308f6b08056758e6fa7dab',
    'assets/category-search-data.js': 'dee8dc96765ee30bf651e6cdce948ed6a96f4256c10983600fc3e4048e9eeb56',
    'data/category-search.json': '5b44ac5bba9bcccb071838fe68fef009298ec4bbd81263fd6e9b07c38d652d06',
    'data/phoenix-records.json': '092851c135d42c7d10e85afa3495e686c2efde4fc65b6514aa7f9260cdb248e7',
    'data/phoenix-source-metadata.json': '12c2ae19edb925861c4777e7ff98b6a216e9871221e36335e098051e6ecd48cb',
    'phoenix/index.html': 'aaf9472f541dca01533c2da935e25dce40d602fa4059ce726e80e1c88860fb19',
    'phoenix/records.html': '1d09700f76c520aaef92889f917907f5646143262ac1e7d0e08a00bfd7235ce9',
    'scripts/check-phoenix-records.py': 'df9795ce7ecbf32f21df3e026e2c3c7b7439a5dbb20d2a25f89c1a8894afc0ce',
    'scripts/test-phoenix-filters.mjs': '90bd9efc760ba8c4b8b1f5eac5bf1d951c1049d9434b8c330bb608b11a77aa47',
    'scripts/test-phoenix-index.mjs': '33de2d6bedc10f529ca2596e03d59c6c9b4cd3c04197acca70c34bd4ff7a083c',
}
MASTER_LEASE_GUARD_DIGEST = 'd989d0b7ed91bc3dc90ff106631cb9224389e39e139065c490decdab43518676'


@lru_cache(maxsize=1)
def master_lease_transition(root):
    pr35_h06_transition(root)
    return pr35_release_transition(root, MASTER_LEASE_BASE, MASTER_LEASE_PINS,
                                   'MASTER_LEASE_GUARD_DIGEST', MASTER_LEASE_GUARD_DIGEST,
                                   successor=PR35_H06_BASE)


def master_lease_predecessor(root, name):
    if name in master_lease_transition(root):
        return subprocess.check_output(['git', 'show', MASTER_LEASE_BASE + ':' + name], cwd=root)
    return pr35_h06_predecessor(root, name)


PR35_H06_BASE = '538ce273098433473d547e6b3a2be7bffed1cc2c'
PR35_H06_PINS = {
    '.github/reader-qa/pr35-current-a4.json': 'f7ccadcd72b70aeabf93e2d691deb4e9a82339cea106cdbdabab314bc752db7b',
    '.github/reader-qa/project-cards-q016.py': '99b553c2124005389441fa3da42ee5fecffb3088d55ce4059db55684b53004ae',
    'assets/search-index.js': '04af2f5858fc95b6b15df22085f99f5f01ee12ca64480a512cbe797dc938816a',
    'research-updates.html': 'ebd9365e661609113cb16c39febfb58c229abbd851934f2e09bb97042ce6b6fe',
    'scripts/build-research-updates.py': 'd42a0959473e7843a7f96298bde7dfbb09b5af8a6d9f2a7a1eb1f26d1233aaab',
}
PR35_H06_GUARD_DIGEST = '3b2385f4c70ff9af71ca9c1104bad499afa5212b44e7e38c0dc828276f67d2a5'


@lru_cache(maxsize=1)
def pr35_h06_transition(root):
    pr35_p03_transition(root)
    return pr35_release_transition(root, PR35_H06_BASE, PR35_H06_PINS,
                                   'PR35_H06_GUARD_DIGEST', PR35_H06_GUARD_DIGEST,
                                   successor=PR35_P03_BASE)


def pr35_h06_predecessor(root, name):
    if name in pr35_h06_transition(root):
        return subprocess.check_output(['git', 'show', PR35_H06_BASE + ':' + name], cwd=root)
    return pr35_p03_predecessor(root, name)


PR35_P03_BASE = '03d7b672e3fa0f480ecf9902a32a2fbf5f88fdda'
PR35_P03_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '39bcdf0c5c544dd5513fcd1ad7cc914c3fa4d070ef884042e78185d140c25f9f',
    '.github/reader-qa/pr35-current-a4.mjs': '7fb33ed592fce862ee5cd5ae784affceaaafe93888452ed23322210d7e58a17a',
    'assets/search-print.js': '1c1b8537454958fba9be0a2ddde5e33429bd9f88de79600a85adbd54264e99f6',
}
PR35_P03_GUARD_DIGEST = '28cbae591c3143f1628ebb1515e9f54f749cfaeb9c874e0d7a544bc7fe3f90c0'


@lru_cache(maxsize=1)
def pr35_p03_transition(root):
    pr35_x03_transition(root)
    return pr35_release_transition(root, PR35_P03_BASE, PR35_P03_PINS,
                                   'PR35_P03_GUARD_DIGEST', PR35_P03_GUARD_DIGEST,
                                   successor=PR35_X03_BASE)


def pr35_p03_predecessor(root, name):
    if name in pr35_p03_transition(root):
        return subprocess.check_output(['git', 'show', PR35_P03_BASE + ':' + name], cwd=root)
    return pr35_x03_predecessor(root, name)


PR35_X03_BASE = '89e18125de059863d346c37cb2c2a34c23db2b0f'
PR35_X03_PINS = {
    'scripts/reader-contrast.mjs': '916274cef39c86cdb54d10ce3a82ec58a51940f8894e0a94c7489415351dfa4d',
    'scripts/test-city-reader-journeys.mjs': '1fdc7c0d9d55f42ddb6b4b5bbaa09899550a6ba77005bcb6c6b2987a1fa6dabe',
    'tucson/index.html': '1db6c006cee002c04f3070e0363d249e097db06fe9664ab512d8ab0acc67a67a',
}
PR35_X03_GUARD_DIGEST = 'a0b7e8ffd8af62a8c068b61a9a49733d01bc1e64af338cca45ec9fcb73b28d31'


@lru_cache(maxsize=1)
def pr35_x03_transition(root):
    pr35_n02_n03_transition(root)
    return pr35_release_transition(root, PR35_X03_BASE, PR35_X03_PINS,
                                   'PR35_X03_GUARD_DIGEST', PR35_X03_GUARD_DIGEST,
                                   successor=PR35_N02_N03_BASE)


def pr35_x03_predecessor(root, name):
    if name in pr35_x03_transition(root):
        return subprocess.check_output(['git', 'show', PR35_X03_BASE + ':' + name], cwd=root)
    return pr35_n02_n03_predecessor(root, name)


PR35_N02_N03_BASE = '44b87f17f570216528cfc186d79abfc2d79aa8e5'
PR35_N02_N03_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '1572f01ad49fb7128bf33f342780cc0f2ca22cbf874821c45d06e67bd6500dad',
    '.github/reader-qa/project-cards-q016.py': '9ef4d58b49ae3fcf3fdafd1779cf899464219ed8fc776f784aed6feffa339186',
    'about.html': '64b5641ca5071f257306dcda1c46804362556b1f9561d55b133e18ac60271a12',
    'assets/city-layout.css': '22c7fd672841fbfa12a8120dae7155eee83a3cd51267c122e6795dc31410afc5',
    'assets/city-layout.js': 'ec26d61eabd5743c5c23426e683fb5196bd7c05cc7ea3c7e24d0545fe687023a',
    'assets/list-browser.js': '185515fe1bf46c408b0cd26989c800f488ca4d28a2b02d5c7b0da2ab9fe979b7',
    'assets/phoenix-records.js': 'c5e4551c5ea29911b7a7d2228fa5e1b989a8a306e695dba0e4e5161900220be8',
    'contact.html': '870b6bbe9b92d695a7e3cda17e7f1e6a74fd4c786730ef9b4081c8f456979635',
    'evidence.html': 'b722effd8a04a44fc01caebc38c1c8c73230d76f82f24ce24d4a1f9d079ead99',
    'findings.html': '0f4b6bfeddfac7c91c9cd733730556bdbc596ba492e406d07115886987c427d4',
    'funding-explorer.html': 'ff0810cbf01efa9a3032177f2af2ffa3f7e0141d36c5b74a3536da7df6a1aa8e',
    'glossary.html': 'c9375d14059ee719ce349990a4082002fb7fa757d92e1f445e7d95800799052e',
    'housing-help.html': '814c826b9903af8886b5f0edd16b965d24fd30eb1acd562c7c963eaba5227df9',
    'housing-projects.html': 'c1c1e4a382e67e0cf32e1d068cdd6c1fc5b15d308a5e16e52b0357e7f6acb61f',
    'index.html': '994ea23d65b5b3501df422cc0ee8e44dbbec3297d2f86c5e49f831f51caa63f9',
    'phoenix/capital-fund.html': '12d26885a5d53c0a2db601cc5ed389c3b55baaf59d433128fad60b4bc04d1f75',
    'phoenix/comparisons.html': '85450c97875945ccb763260d0ad5de1e3824be6d66b6b60fc6db52528a7a0b90',
    'phoenix/corrections.html': 'c69c46d6e9f97eb328f479c50cdec410fe03f03a37bf953ada51206a36aeae1c',
    'phoenix/glossary.html': '082c80813eb663bdfddb28cde1fc93eb19463f5c0b7d1d12a8455f4189d76785',
    'phoenix/housing-help.html': '24b37647f1cc634789b440246315d921ecb093bce984ed174af1d7b22c39d219',
    'phoenix/inaugural-report.html': '99254aa94a15f07311d2a45420d93e96ad9ff47020eea76292f7e3f1609e6e5a',
    'phoenix/index.html': '4ea22601a37a68b46819e2fb789a68900a7bfd078cb9d84d58e945ba8e36d09f',
    'phoenix/projects.html': 'ba681aa4d17a21f696ed96525aa1c2a81dc5684c32f3411af5cbb05f2e3c7515',
    'phoenix/projects/25th-at-bell.html': 'e55acfa36a81f60dc2605cfe26520b97f0558298a0e44f842017e3fd5204d9d4',
    'phoenix/projects/moreland.html': '27a43b2d6b1b049cb1414c6f4b0d290e74440f5ca02ab9e144aaaaae2d77711b',
    'phoenix/questions.html': '6e54df4735fc7a0f62821456b3c56f9a72911bb1d2138aea013d5f649fc844b3',
    'phoenix/records.html': '374cbb5537cae4778350ee94291e549ceafea4e2996caeeecbec1da08eb1ac1d',
    'phoenix/search.html': '4d0a7f9fb03fe97ce1dbf1c4b3c483f671013bab1b23e2607b6bf922eb034e50',
    'privacy.html': '4aadf429f54195aca1b6527b17789fc050efeacbf1112d69079905d4162171ea',
    'questions-records.html': 'b3eb0d4884a78c26a5b0b5a0f73fae3a49293a779b1cfcb5a143dbc260d55261',
    'reports/tucson-housing-funding-outcomes-2026.html': '191b43fa60a02a90a4be039728101bf3ec99f8c288ce0a2efa489be85af7fb3d',
    'research-center.html': 'a539bdefa93445ec41158cd0efad0c1e94fbd92c6c87e913625cf960b042cbe4',
    'research-updates.html': '0267a8be3b4e45d47fb92112f704d39858ba2d2cec67b35add6be102451215be',
    'research.html': '5371b0f45ad3a839381849ec8d14d64ef874baf142e72667c6f26bad6d4819d3',
    'scripts/test-list-browser.mjs': '8df23238f672d69d65c16012b80ece8c1aa26fac1d18525f7bafcf4f16540b3e',
    'search-all.html': '18d0b885c73e60f3d4fe1444d94ddc2b1a40367069e33ae3a4a5f0989919b448',
    'search.html': '15f0db6e4c41b543605e1a3510fceaafaec63b8e71cbda92bf4227c2d3e8a365',
    'tucson/index.html': 'f01b2e80402f2f6582844b8651b8eca0fc5c261c1fb2e72bba0201ab3f5c1831',
}
PR35_N02_N03_GUARD_DIGEST = 'd8c10c0ed25d51bd0fc66bc493af2b48be6c934032065c9dea56dfbb3a8124bb'


@lru_cache(maxsize=1)
def pr35_n02_n03_transition(root):
    pr35_s03_transition(root)
    return pr35_release_transition(root, PR35_N02_N03_BASE, PR35_N02_N03_PINS,
                                   'PR35_N02_N03_GUARD_DIGEST', PR35_N02_N03_GUARD_DIGEST,
                                   successor=PR35_S03_BASE)


def pr35_n02_n03_predecessor(root, name):
    if name in pr35_n02_n03_transition(root):
        return subprocess.check_output(['git', 'show', PR35_N02_N03_BASE + ':' + name], cwd=root)
    return pr35_s03_predecessor(root, name)


PR35_S03_BASE = '5ad1dbbf00de32a0ed8a729c62df839b34143031'
PR35_S03_PINS = {
    '.github/reader-qa/project-cards-q016.py': '07c153f04d59ac9da947bf5a49ea58ec70125c23ca7c6103afd1f7712f0e22de',
    'archive-phoenix.html': 'bb159546ed43d639937c0ad3008a50d7bb0b4667d2ab0b509f3ba6e4c2a35d5c',
    'assets/category-search-data.js': '04bd50413f49d905ad627add048350acccdad18c08ab379e8fb26906476dc96c',
    'data/category-search.json': '9e1cf8671ff9fe3207181706398fd911709e60fd0b7276dfcc1272da9697cbf5',
    'data/phoenix-records.json': '875009c100182963ddaf49b61bffce6bbff7e211f5dca828578ca58c5d3986aa',
    'data/phoenix-source-metadata.json': '97f4a566e02875c3fe96739ee421b8b8554c46e09ce1af5f7f06c47a6e39da64',
    'phoenix/index.html': '1f75da314a6672719d464718fb8d2513bfba3cb27425d392d17948f7a9f8bd18',
    'phoenix/projects/moreland.html': '48873a74eba39644ef62f0ef8eae7fc8aee6b9b3016494ff64d8d9a0e95e10d5',
    'phoenix/records.html': '0bb3303538e631387bad4fca23feba94cf75437a747f4c49b52d7c2383463368',
    'scripts/check-phoenix-records.py': '13b116d12a58510d29c108ccadac64629a8a263b26c9a772223b98ce2c878ea1',
    'scripts/test-list-browser.mjs': '996deab9ba9c3ba87b8a7580869209cf73fd26d8dc33cf4e9ee668c2f96ba73f',
    'scripts/test-phoenix-filters.mjs': 'de3c82e1142daff0403a48c5630a03e0f3e27a806a43f91e05846983cf7e8f7e',
    'scripts/test-phoenix-index.mjs': '4c498f0904f5d7824b7fc47d32b3acea2578ea47bd9f59fdffa374a6510e92de',
}
PR35_S03_GUARD_DIGEST = '30e2a2cdb5a7e4ca145368b6cc44d320e7eea0b60ce49a61f5e3f52b28b1e1a0'


@lru_cache(maxsize=1)
def pr35_s03_transition(root):
    pr35_i04_transition(root)
    return pr35_release_transition(root, PR35_S03_BASE, PR35_S03_PINS,
                                   'PR35_S03_GUARD_DIGEST', PR35_S03_GUARD_DIGEST,
                                   successor=PR35_I04_BASE)


def pr35_s03_predecessor(root, name):
    if name in pr35_s03_transition(root):
        return subprocess.check_output(['git', 'show', PR35_S03_BASE + ':' + name], cwd=root)
    return pr35_i04_predecessor(root, name)


PR35_I04_BASE = 'a03ac5cad535d9087ffb74fb888eea8d85f3f754'
PR35_I04_PINS = {
    '.github/reader-qa/project-cards-q016.py': '74743365bf9fcfdc721ba6d93982031df3c74619f6d2e1232a9f4454198eb0e5',
    '.github/reader-qa/reader-upgrade-search.mjs': 'd90d9893f9b0771c4b5a7ad19428b59fc47904dcef7209f79d45fa9e828f971c',
    'archive-tucson.html': '1b6f79a61af13f253f7b0513a1d4d1fbc7bf3e40694137ceb4de7b0b2a6132b2',
    'assets/category-search-data.js': 'f8042b2e31ddf768956a232a3226fddc7af3b4b580c4a3727292bc5805e4da22',
    'data/category-search.json': '37ae3ea4483504c398c88dedeb565c05c8f3746d7748d7ceaee4a6b762c9aefc',
    'scripts/check-list-baseline.py': 'a74e16cd52a130ac04b6f8b35a8b73b957ff1914723cc50974299ec5682abfe2',
    'scripts/check-regional-editions.py': '1e61e933c32ac988727b3d45fa6f4a60fbe2e8c17d30e5369161d825c29b2b36',
    'scripts/test-category-search.cjs': '182e723f78988462f9f182b1b4a4a36365c6047265ab7eb64cd06890782cc9a0',
    'scripts/test-category-search.mjs': '0d9b3afa15376d574944454c77b3f8f5ab13a5bdf89424e55191467e9a9e2c20',
    'search.html': '9fd16261fc8a62e42d480b1963bda923cb93a7ebdec793db24e8d0c600690e91',
}
PR35_I04_GUARD_DIGEST = '46f3e36bfe2ebc6e3160fc4043e2f51cbc7ab31d813eb8c2a0c165fe98733730'


@lru_cache(maxsize=1)
def pr35_i04_transition(root):
    pr35_i05_s09_transition(root)
    return pr35_release_transition(root, PR35_I04_BASE, PR35_I04_PINS,
                                   'PR35_I04_GUARD_DIGEST', PR35_I04_GUARD_DIGEST,
                                   successor=PR35_I05_S09_BASE)


def pr35_i04_predecessor(root, name):
    if name in pr35_i04_transition(root):
        return subprocess.check_output(['git', 'show', PR35_I04_BASE + ':' + name], cwd=root)
    return pr35_i05_s09_predecessor(root, name)


PR35_I05_S09_BASE = 'dc0fbddebfb4e5067eb5c20d892c03ea459163c6'
PR35_I05_S09_PINS = {
    '.github/reader-qa/project-cards-q016.py': 'e6450b71bcd889819712a2e02c322b5d22574e732a068b1cc54547570a8faf0a',
    '.github/reader-qa/reader-upgrade-search.mjs': 'df63c6640ccbde9af982015cc34e635473b46abb9c16356e6fdec4d4bf2fe3e8',
    'archive-phoenix.html': 'a6725fc832ccf901f3b20cbbe4d6c33049d4ad53de7697324b16b6b59ca95886',
    'archive-tucson.html': 'bdd96c404267f8278be4058e6c4da1295d2ab1e18e3efc10eb92ef56ad93b1ba',
    'assets/category-search-data.js': 'a7d194cc42de832f95c5551b481bd3ee5786ec63f59d0c5c92f68f269cdeb90b',
    'data/category-search.json': '073ebf8ac34b9643c72f6b97c5cd07b7e609dcce6d7a9a589ecaa26bc32fe9ee',
    'scripts/check-regional-editions.py': '76f0ead2e76a136772b993d7be8eb5c8e4767bfc7508e4677c3c50c83cd8faae',
    'scripts/test-category-search.cjs': '557b9ee88340f948b4769e5b5c97f6197c7512428af57befad242f037fc03869',
    'scripts/test-list-browser.mjs': '8603cb91c0dbdb971b92eedd3f255d4e48247b9b0f64606c7eff1d5e7fec7132',
    'updates/2026-11-14-arizona-housing-research.html': '9c932f1364a7d24f734cdea479bc3395b3ac63fd987cedb68b10c5a6c93c08f2',
}
PR35_I05_S09_GUARD_DIGEST = '5638443eff8570a7f6afe00d0ef83720edb9d7f475ef1fb0e6a47631ef5f6388'


@lru_cache(maxsize=1)
def pr35_i05_s09_transition(root):
    return pr35_release_transition(root, PR35_I05_S09_BASE, PR35_I05_S09_PINS,
                                   'PR35_I05_S09_GUARD_DIGEST', PR35_I05_S09_GUARD_DIGEST,
                                   successor=TONIGHT_BUNDLE_BASE)


def pr35_i05_s09_predecessor(root, name):
    if name in pr35_i05_s09_transition(root):
        return subprocess.check_output(['git', 'show', PR35_I05_S09_BASE + ':' + name], cwd=root)
    return tonight_bundle_predecessor(root, name)


TONIGHT_BUNDLE_BASE = 'a7ea7d12c88d280166e5e1f34b10b78065085060'
TONIGHT_BUNDLE_PINS = {
    '.github/reader-qa/hamc-cutoff.mjs': 'ab5657b0acdb2ac3442c2f866f2e3215e5b1a30e2e1fcee6d7d01772eeaf9818',
    '.github/reader-qa/project-cards-q016.py': 'd48b60c271fd2f9bc0d3b93496c4de2921a732b73d80996fd62967b2d9516a2c',
    '.github/reader-qa/reader-upgrade-search.mjs': '4c4a8698a480eb77d095f2f8a3c89f45fe2fa0947f845c7c5c085e6c0bbf910f',
    'archive-phoenix.html': 'e636f7a555dc1146db6cd7d3a4020016498f41a92c2111f5db967e58c293824a',
    'archive-tucson.html': '2b3355c5380c6cf314b9332c8bc6fc9d05c976fff08a060d7eb5f4e07302a289',
    'assets/category-search-coverage.js': 'afe00e0d5f045086b345e719dd6aaeacecef68c804ce2c710f29e8c818ac9e53',
    'assets/category-search-data.js': 'e9e5739f10caa1a3b7ade9f428086315f108810351553562db25eb729610b9b8',
    'assets/search-index.js': '1e8e526e04f9dd374d956ec2587aa5de01de46143f5ca610e4dc27a599caf006',
    'assets/search-source-urls.js': '862d4bdac2d6520adc597a90b57ed99b93b1867fcfc0f8588e275d478ba455c9',
    'data/category-search.json': 'd321bec45084891cbe47cac94ce12d56afbf85ea0aa8df21130cae0511f043a9',
    'data/phoenix-records.json': '6354cc53dfba0b6c8bcd12cf322bd7842bd599856c8dfe3ff91acf3c97f0b2cc',
    'data/phoenix-source-metadata.json': '5b085557b35ee62be70817c5d16fb16440cea06d0360767e8c9cbb0400711898',
    'data/search-coverage.json': '6f419df0552724c94c1281eb2130fd1200f50b0e0321b7393b737bd6b077f928',
    'housing-help.html': 'a185bc5f1fedd5212dfd07a105bf4d63d0a0d8bc534d3f96b92a29ab779ca8df',
    'phoenix/housing-help.html': '1025e87e42bb5552b464bb5100ad3cafa691b232fc78d3a4da1dde8cb5e6f01e',
    'phoenix/index.html': '00072020ed88cd1cc98cc1c1833083cb3bec276e4b2b177c068539bc39988e4b',
    'phoenix/records.html': '2d3d2e7da6b30bb346fc5a00f3636fab1e577e1c54e36727a7a86d8fe52d6910',
    'scripts/build-phoenix-records.py': 'b4f6a72eb080615371ac1230225e6df797ba7e5551aade6171d691ead424f5dc',
    'scripts/check-phoenix-records.py': '7187dfe6bde7aa98a1380e9ac1be56b7240a05fadd073c564be21b72fe473de3',
    'scripts/check-regional-editions.py': 'a576f3d1158202f7b14d2854b437aa4ff2e5ae9d050bf2074479c01bd1f97717',
    'scripts/reader-browser-test.mjs': 'd8ed4353cbd3c82ba4c92b36efb6bf3d22d118b20784a042517bf8b931c56e50',
    'scripts/test-category-search.cjs': '213e853f9fd780950e1d960686d07aa23a8f849d1de38e8b93855b18897d2fd4',
    'scripts/test-phoenix-filters.mjs': '5f90895f8d17f4b5eff562573d6edeaa54a44b49948ca1660c197a0245f9d76a',
    'scripts/test-phoenix-index.mjs': '12dc87e3cd6298bc92d35916191d239270633f95f3d61ec272bd412f5a73db10',
    'scripts/test-search.cjs': '25bd7fd2c905e270abdba7dbd3ab9109291580e882bfdfb2fd0989f6b0102337',
}
TONIGHT_BUNDLE_GUARD_DIGEST = 'bac43836997a475366e4b2023af820462c7ced5afb6364ad143f4413c3dcdf56'


@lru_cache(maxsize=1)
def tonight_bundle_transition(root):
    return pr35_release_transition(root, TONIGHT_BUNDLE_BASE, TONIGHT_BUNDLE_PINS,
                                   'TONIGHT_BUNDLE_GUARD_DIGEST', TONIGHT_BUNDLE_GUARD_DIGEST,
                                   successor=TONIGHT_TEST_BASE)


def tonight_bundle_predecessor(root, name):
    if name in tonight_bundle_transition(root):
        return subprocess.check_output(['git', 'show', TONIGHT_BUNDLE_BASE + ':' + name], cwd=root)
    return tonight_test_predecessor(root, name)


TONIGHT_TEST_BASE = '753d1efd71542d3d6051cf562ae1f6c3f3ee283a'
TONIGHT_TEST_PINS = {
    'scripts/test-funding-framework.mjs': '47be9cc67541820569b7d84a6022a1f58f0df56d7af7c549bcc3060fa137a157',
    'scripts/test-list-browser.mjs': '53f2278283f4877252d2de74d87b91373c7af7e69dc132ada0c371d3e8c6caaf',
}
TONIGHT_TEST_GUARD_DIGEST = '5d4853800072f65b1e540d681f09e5505a6ac67ac3cc664078c52f3bbd3d6b2e'


@lru_cache(maxsize=1)
def tonight_test_transition(root):
    return pr35_release_transition(root, TONIGHT_TEST_BASE, TONIGHT_TEST_PINS,
                                   'TONIGHT_TEST_GUARD_DIGEST', TONIGHT_TEST_GUARD_DIGEST,
                                   successor=TONIGHT_SEARCH_OPTIONS_BASE)


def tonight_test_predecessor(root, name):
    if name in phoenix_questions_transition(root) and name not in ('_data/phoenix_question_cards.json', 'scripts/_phoenix_question_cards.py', CONTACT_GUARD):
        return subprocess.check_output(['git', 'show', PHOENIX_QUESTIONS_BASE + ':' + name], cwd=root)
    if name in phoenix_questions_transition(root) and name not in ('_data/phoenix_question_cards.json', 'scripts/_phoenix_question_cards.py', CONTACT_GUARD):
        return subprocess.check_output(['git', 'show', PHOENIX_QUESTIONS_BASE + ':' + name], cwd=root)
    if name in tonight_test_transition(root):
        return subprocess.check_output(['git', 'show', TONIGHT_TEST_BASE + ':' + name], cwd=root)
    if name in tonight_search_options_transition(root):
        return subprocess.check_output(['git', 'show', TONIGHT_SEARCH_OPTIONS_BASE + ':' + name], cwd=root)
    if name in abc_mainstream_transition(root):
        return subprocess.check_output(['git', 'show', ABC_MAINSTREAM_BASE + ':' + name], cwd=root)
    if name in dec4_audit_transition(root):
        return subprocess.check_output(['git', 'show', DEC4_AUDIT_BASE + ':' + name], cwd=root)
    if name != '404.html' and name in reader_recovery_transition(root):
        return subprocess.check_output(['git', 'show', READER_RECOVERY_BASE + ':' + name], cwd=root)
    if name in atom_alternate_transition(root):
        return subprocess.check_output(['git', 'show', ATOM_ALTERNATE_BASE + ':' + name], cwd=root)
    if name in reader_dates_transition(root):
        return subprocess.check_output(['git', 'show', READER_DATES_BASE + ':' + name], cwd=root)
    if name in tucson_project_transition(root):
        return subprocess.check_output(['git', 'show', TUCSON_PROJECT_BASE + ':' + name], cwd=root)
    if name in arizona_snapshot_transition(root):
        return subprocess.check_output(['git', 'show', ARIZONA_SNAPSHOT_BASE + ':' + name], cwd=root)
    if name in phoenix_first_report_transition(root):
        return subprocess.check_output(['git', 'show', PHOENIX_FIRST_REPORT_BASE + ':' + name], cwd=root)
    if name != '_data/moreland_project_brief.html' and name in moreland_brief_transition(root):
        return subprocess.check_output(['git', 'show', MORELAND_BRIEF_BASE + ':' + name], cwd=root)
    if name in bell_brief_transition(root):
        return subprocess.check_output(['git', 'show', BELL_BRIEF_BASE + ':' + name], cwd=root)
    return (root / name).read_bytes()


TONIGHT_SEARCH_OPTIONS_BASE = '0e105ca07324b24b3d7d9679c9ea4edc49cfb692'
TONIGHT_SEARCH_OPTIONS_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '875657e28f8c17b8b4f95db48ca4a40043bd1083a7fe7c1c969128a6415387a3',
    'scripts/test-category-search.mjs': '05bcafa499b3844c589ffa26bc9fe2c9b7d7ca17faee46dc800bf77f5d660f0d',
    'scripts/test-search-options.mjs': 'ee991ba38721a84da8f0dc74965d69f58f3c5c1c5bbbd3c3b41a949027b91a39',
}
TONIGHT_SEARCH_OPTIONS_GUARD_DIGEST = '284b792f14f1af9d8dd5dac060ab5c76b089c0bff755f94bf0b652bc2e6cb6a9'


@lru_cache(maxsize=1)
def tonight_search_options_transition(root):
    return pr35_release_transition(root, TONIGHT_SEARCH_OPTIONS_BASE, TONIGHT_SEARCH_OPTIONS_PINS,
                                   'TONIGHT_SEARCH_OPTIONS_GUARD_DIGEST',
                                   TONIGHT_SEARCH_OPTIONS_GUARD_DIGEST,
                                   successor=ABC_MAINSTREAM_BASE)


ABC_MAINSTREAM_BASE = '99f640eeb058b460544b6fcda59628c80b2e9473'
ABC_MAINSTREAM_PINS = {
    'scripts/test-list-browser.mjs': '8b0b6d56c410f74cd5439817bfc9534e5d9853a0bf18117ac2870e27b194a0a2',
    '.github/reader-qa/project-cards-q016.py': '716a3470540a8068cc5399e6f83587434f5a765ae32bf1483ba1830b303783b6',
    '.github/reader-qa/reader-upgrade-search.mjs': '3470d7421b683f54369c68ee047377a1a5f739c67a2546d49291622356744335',
    'archive-phoenix.html': '94e71798cc79e0f67185ddb93a3a96f974f4a131093b235ca97b50af099766ab',
    'scripts/test-category-search.cjs': '5b2333bcb061001379ebda738395af2b7946b3a6c14d31cca5d091970f4bb672',
    'assets/category-search-data.js': '43cad44148bdfeb69236897a443d904151f21717343516e6269036cb50eb7e7a',
    'data/category-search.json': '0aa0da044ef12a6678ae591888028b1d385ab992a4ac239b480cb336211c148e',
    'phoenix/housing-help.html': '80b3c20d367567dd043ac38cbe14dcdc6088673e6f81f1ef015b5a4c5d5d1352',
    'scripts/check-regional-editions.py': '3eb7456710d0e5e320de5dde314d931fd83312220f0ed67691a0daafe7981747',
}
ABC_MAINSTREAM_GUARD_DIGEST = '464217315ae108ee265f075fc942b27b99463a3a220bb5cddebc3528cdc46af7'


@lru_cache(maxsize=1)
def abc_mainstream_transition(root):
    return pr35_release_transition(root, ABC_MAINSTREAM_BASE, ABC_MAINSTREAM_PINS,
                                   'ABC_MAINSTREAM_GUARD_DIGEST', ABC_MAINSTREAM_GUARD_DIGEST,
                                   successor=DEC4_AUDIT_BASE)


DEC4_AUDIT_BASE = '7f6edaf676decf19d977f628f2c3d0b5323b5e31'
DEC4_AUDIT_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '1882eb6ff3e6fa773a414e7372bd35b571006aaaa5804786338a31363e59a826',
    '.github/reader-qa/project-cards-q016.py': 'c15ed306d6e4667f75d111b3302e3b227534938d750e5ea4b24abcd06f55ec4b',
    '.github/reader-qa/project-cards-r5.json': '17abf489744df6cbd6cd78ac7893ca92c5f7709bc8803a7cbe255a71ffee8956',
    '_data/tucson_weatherization_and_vail_resources.html': '7f729b4d6b5cfda00e5b153c02a128169883139f03d22c584e6fb6e73c226846',
    'assets/category-search-data.js': '672255ea365602c39506de6dae737d33660befd073cb6900e5a71816aaf9f81b',
    'assets/search-index.js': '72b51c99721dbc0090813ffebf5c22763f0de436e97a397de338f3ad7e106f38',
    'assets/search-source-urls.js': '92e4ee5a31155681e67482d189bd0d6ec1ef5fed0bdb94fb6de4de2fcba9b482',
    'data/category-search.json': 'acfe75f0c1261af257068f977bed1eb670894459d56c36a4a137aeef757f3e70',
    'data/search-coverage.json': '059a557c5481c82ce0a3d94446d51f65b7376f5d03d40a5081fce008a3fe96c7',
    'findings.html': '3f7f6a23c085b76339cef7a9ddde942e54255554263ec3db30f40e9f24fb9e5c',
    'housing-help.html': 'd0bce5aff18ce0c0b849f20b14b4b8107e4321df499e9846c0c832d02695decd',
    'housing-projects.html': 'e322fcc4c9c1ae5d553f70e8815cec0c915167e1a2b3274f58f54eaf40502631',
    'privacy.html': '827d5e038fdcf147a284b42350cfd9ff054b24c851b56594e85e32045fdbcc2c',
    'research-updates-archive.html': 'b6dd53b5def76dbd0ddfcf47189526f5a834157c53d98c73a9ca88219e54b692',
    'research-updates.html': '047a9fde068f5dc3a2e129957934c408cfa7827d10566eece996b851bf239f06',
    'scripts/build-research-updates.py': '7519ee4fc106d462c5ad7cffdcaed66d90db589dbf8364fa366d475159751117',
    'scripts/build-search-source-urls.py': '62828d997a83d7709b16c820585523b8f0f72c2c7a3aa72563536a45a02ca4d8',
    'scripts/check-regional-editions.py': '399be781e59d045032fb066b33a5dfe082a547992ea4c8b2282ce808651021b9',
    'scripts/test-category-search.cjs': 'bdcd2fb03b371442752273caa5cb922cc13cf88a689c0dcd5496bcd7516c3b61',
    'scripts/test-research-updates.mjs': '4d48b19be73bd671a0931a4c76d23e3e81b6ee1c74750036c474dde3bf77af08',
    'tucson.html': '52d1ffba318f591c88aef2d77b4a2ddf22b4de90bcd1478edc988ca4a50acba9',
}
DEC4_AUDIT_GUARD_DIGEST = '5a21f1a75f6dacedf768875c3e69ecf1797f1920a9ea85de34938a0bfc918de6'


@lru_cache(maxsize=1)
def dec4_audit_transition(root):
    return pr35_release_transition(root, DEC4_AUDIT_BASE, DEC4_AUDIT_PINS,
                                   'DEC4_AUDIT_GUARD_DIGEST', DEC4_AUDIT_GUARD_DIGEST,
                                   successor=READER_RECOVERY_BASE)


READER_RECOVERY_BASE = 'ef5b817c149069b77100644ad87899b6204366f0'
READER_RECOVERY_PINS = {
    'scripts/organization-browser-test.mjs': 'e1a042099b3df3c9fa45c9a94d82c2b03aff4e24b2e8da6192f30a7aff44bfeb',
    'scripts/reader-contrast.mjs': 'ab8026e54ba832ba47ed0a6badd9e7c1a6c5dd7db0f5098c78ab6107cd3e0b55',
    'scripts/test-city-reader-journeys.mjs': 'adac70ad3850622f6c3c84794105d6c3040510d34eb746e0e352edbb6e9a8d9d',
    '404.html': 'b223cf617f02a4bd78ffd2ac3dca6e861eb52ae474c40b81c6a3b3ee54d6503a',
    'library.html': '1144f2e0200553074b0c72ead9622694c5f46cc9e4a0581a780427286517a060',
    'phoenix.html': '1618dc6bfbe7feaac84c722a5de0d5e588178d5fb80daba9540a3b1189700e2d',
    'scripts/build-regional-editions.py': 'c70adb74050c7f932fee70f8a49dcaa77a4a04f6dd7dc30be548c663f5c5450b',
    'scripts/check-reader-data.py': 'e730574fb6abe0676bb9997c56488717c18ca730c36f015d348caff2059278e8',
    'tucson.html': '6ae66d0c4e1cda1dc7a9a916046648cdf3598b033912ccb8d8d1b27562aa8d06',
}
READER_RECOVERY_GUARD_DIGEST = '8e0f6a54d2174fc88fa1165c9b49ab4a0b17b81788755108ad48c0787dc2d6e9'


@lru_cache(maxsize=1)
def reader_recovery_transition(root):
    atom_alternate_transition(root)
    return pr35_release_transition(root, READER_RECOVERY_BASE, READER_RECOVERY_PINS,
                                   'READER_RECOVERY_GUARD_DIGEST', READER_RECOVERY_GUARD_DIGEST,
                                   successor=ATOM_ALTERNATE_BASE, added=('404.html',))


@lru_cache(maxsize=1)
def atom_alternate_transition(root):
    atom_alternate_predecessor_bytes(root)
    return pr35_release_transition(root, ATOM_ALTERNATE_BASE, ATOM_ALTERNATE_PINS,
                                   'ATOM_ALTERNATE_GUARD_DIGEST', ATOM_ALTERNATE_GUARD_DIGEST,
                                   successor=READER_DATES_BASE)


READER_DATES_BASE = 'ee8186137eb7666f8a12463f7a7d87c500b8619e'
READER_DATES_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '80f5cb80b951f083a18d4c7e3eccc5e663f03fd69ffa7efa190305e702e3aa87',
    '.github/reader-qa/project-cards-q016.py': '671f6b1156ee628aceffe22888b4800456fe8a435c00524f9376fefb10548cad',
    'archive-tucson.html': 'afd65d3dd5ca08a796258eff57ce04e3f28270d97060f4c59e42a6d479990a60',
    'assets/category-search-data.js': '421065943484a7419a4fb20f6dc0889f909ce0da50b7244de2dcc6d6b15dd650',
    'assets/funding-periods-data.js': '6f9ba4523457a8384a1d0027f133ddf134c2239b4207fffc3c7f8f789e397ce5',
    'assets/search-index.js': '5f7f1bfa08bc69abdca6e62e085f9d388ae61b65d24365228b36a52f83f7a2cb',
    'data/category-search.json': 'fb52ed25bf7309debc84cbf74644c791006a081b2a3bbec2cfb6fb9b0e0fa699',
    'data/funding-browser-periods.json': '6501bc8af6661c870cb8995359ed2bc4ec1c223c6062bb66194b0ff11d93c87c',
    'data/funding-periods.json': '78d39936c5beea7dd68ed29fb0aee9f12fa7bd45eb1bbd3e7028b903113bca32',
    'data/phoenix-records.json': '3706d9df220f8f83b665b6eb32b3a0e863b3e6df4a79ae201d1da146daba8627',
    'phoenix/glossary.html': '1b1d35b4205612ddd4db9cd2e8c61ff5056914abc18a0963be611ebdd92fc9ec',
    'phoenix/inaugural-report.html': '65926c2bced044a537294516b88e80930fc81f85d05a001542e917da448a4f22',
    'phoenix/index.html': '5ff1cc05686d91bb184d5506666ee21225f61d6b4842f2327b44fbacc716b673',
    'phoenix/projects/25th-at-bell.html': '7c5161435f4c14822cb9efe3e609391acfb6e1e3591aadaac3dd03b30db0679b',
    'phoenix/projects/moreland.html': 'fb7e3239d9039baff691120944bf26fec5983be2c0d66dd9bfe024cffa66a4d4',
    'phoenix/records.html': '867320950d0141b7f6128385df847d41eab28a4ed4d2fdbcbfd24898559523f1',
    'questions-records.html': 'cea4e73fe701fea3ab1a8eca3518dc1db3d8f3deed25c5d5e21046929670f5a0',
    'scripts/test-funding-periods.cjs': '374c1ad64673517d2f2dc0f19cfdb0464323a03662e3002c0b029684fddef12b',
}
READER_DATES_GUARD_DIGEST = 'ca2b35b3f8deee5daaf15a1f3a94fb20734f552f66a0c4deb3923d34405f3994'


@lru_cache(maxsize=1)
def reader_dates_transition(root):
    return pr35_release_transition(root, READER_DATES_BASE, READER_DATES_PINS,
                                   'READER_DATES_GUARD_DIGEST', READER_DATES_GUARD_DIGEST,
                                   successor=TUCSON_PROJECT_BASE)


TUCSON_PROJECT_BASE = '94d7c6a3bbf5c41a57a9d68993a3b3e040b5b5bd'
TUCSON_PROJECT_PINS = {
    '.github/reader-qa/pr35-current-a4.json': '72ae4cf4474f423ee7e7d6e3367c68141ad004a1cfea7dc913bf2d2d3ef4756d',
    '.github/reader-qa/pr35-current-a4.mjs': '90335a52b415410233ec5f5eb8e953c7dca200bb73b7d609c864d4ebab8b6cc4',
    '.github/reader-qa/project-cards-q016.py': '733a5c308775c9f4c32edff3c6f25dc6980027334ded66aa40a9dc3d089cb99d',
    'assets/search-index.js': '2a87ddce5f38a67301cb148b50a8d3b63f858c64d1c6e050b2604da1e523f72c',
    'assets/search-source-urls.js': 'd194b8107d817cab7bdb974ca7df3f09a392990696db5bab294addcad671208e',
    'data/city-reader-guide.json': '6d3ce4d8fb69f2e1cf69d65dd23cf24a66aec899465ff7643091295899ac3496',
    'data/search-coverage.json': '0fb326636898dc01b72c9cadfe162ee3e773cac93123c9469166c4265fdd74c2',
    'housing-projects.html': 'e96056d6ffae6a2fbbd9114459a8ffab0a02262201e630852eefbb84656abf5a',
    'reports/tucson-housing-funding-outcomes-2026.html': '8422e1f3ca0bacfca59d9f51a1af09447b5b66c0581de60d65a0b216858d2827',
    'scripts/city_reader_guide.py': 'e8d9ea1bbe6986cfe7bdf6e1b92d420e70208ca9e3595974f707c0af7c374ff1',
    'tucson/index.html': '4af2b58b599ef2a2788b2201931531ba998341e2a2b2e6e4f26a446d62781b7b',
}
TUCSON_PROJECT_GUARD_DIGEST = '7eb58a730bf9e02aaa03294252f3a10b935067e19c20661d6c41118ae8ef3217'


@lru_cache(maxsize=1)
def tucson_project_transition(root):
    return pr35_release_transition(root, TUCSON_PROJECT_BASE, TUCSON_PROJECT_PINS,
                                   'TUCSON_PROJECT_GUARD_DIGEST', TUCSON_PROJECT_GUARD_DIGEST,
                                   successor=ARIZONA_SNAPSHOT_BASE)


ARIZONA_SNAPSHOT_BASE = '1ce35063e41e0283dd21cc027e7437cb1d5cde3e'
ARIZONA_SNAPSHOT_PINS = {
    '.github/reader-qa/project-cards-q016.py': '4b7903ba0dcbbac91e661acc5cf99a85e7e7d221440ec72fae40496f2d7729df',
    'archive-phoenix.html': '718c5e9bc6f113e4501200ba7c813715fac4bd02c88a5e2c0b4c892725be8a18',
    'archive-tucson.html': 'cb277d35dab8b61b058b7efbbe5c83c56ac9f99a1b5080fd993b870908163bff',
    'assets/category-search-data.js': '8c70580a8c8fe9960b695b13fa9b823171573475c6e5ef1568f1a08c1c3233be',
    'data/category-search.json': 'b7931fdc1a058c1c6e0a51860682decc5539724ada6ea316097fa4e9467cfd80',
    'updates/2026-11-14-arizona-housing-research.html': '8effd8183c29ffb57d5285957b48fbdf4d1a334e28c889e1dc49264c49c85c4b',
}
ARIZONA_SNAPSHOT_GUARD_DIGEST = 'b90318708abb097b730d2e6bbbdc8d706e8842703ac0a5b501f4c2617379f499'


@lru_cache(maxsize=1)
def arizona_snapshot_transition(root):
    return pr35_release_transition(root, ARIZONA_SNAPSHOT_BASE, ARIZONA_SNAPSHOT_PINS,
                                   'ARIZONA_SNAPSHOT_GUARD_DIGEST', ARIZONA_SNAPSHOT_GUARD_DIGEST,
                                   successor=PHOENIX_FIRST_REPORT_BASE)


PHOENIX_FIRST_REPORT_BASE = '04a4a60cb67d77b84931419fd0096ec9407e08ba'
PHOENIX_FIRST_REPORT_PINS = {
    'phoenix/inaugural-report.html': 'aed2efdb8d615f887ef888a8bb5c68b67552b048dd3ccb20b3023f00e6fb4379',
    'scripts/city_design.py': '7f1f289e61031660c1dc6626026e0cd474883e80e92b64ce8380456c0a1d1f64',
}
PHOENIX_FIRST_REPORT_GUARD_DIGEST = '3630b63674aef8e2e7fb5ece0cb2af58f08c9b7891d8c784d2b2fc53036560b6'


@lru_cache(maxsize=1)
def phoenix_first_report_transition(root):
    return pr35_release_transition(root, PHOENIX_FIRST_REPORT_BASE, PHOENIX_FIRST_REPORT_PINS,
                                   'PHOENIX_FIRST_REPORT_GUARD_DIGEST', PHOENIX_FIRST_REPORT_GUARD_DIGEST,
                                   successor=MORELAND_BRIEF_BASE)


MORELAND_BRIEF_BASE = '5d4876fb03f60a235b1965d7a0e7d54deeed3c71'
MORELAND_BRIEF_PINS = {
    '_data/moreland_project_brief.html': 'bf25139a36c5010434790be5d85c97a2d7d285e18614fd480ff471c880d5a864',
    'assets/phoenix-project-file.css': '47a48401054572446ea8c64c41d9a7691cc1aec9bb6a8cf7f9643f50958705e4',
    'phoenix/projects/moreland.html': '14315224783c2899984b7d91528a49fa4cf756f451a58b9c02a707ad957944f3',
    'scripts/build-phoenix-project-pages.py': '0e7cecb6048d6bfb5f0dcf2a2eed98c11c48cb3dea227fb83e2cbfc08def69a8',
    'scripts/city_layout.py': '530efa7be1a077894b297c12e122141a4be5b3b2dbc0a82f033c8f52595d69a4',
    'scripts/test-city-reader-journeys.mjs': '41ec7ed07099a8f355a668bd01da3490f2e40060031b185fa3f86816ca28a57c',
}
MORELAND_BRIEF_GUARD_DIGEST = '9f3c2a77a479617bed84778288d9135b1da1b78a87d631bf1d5b7af14f6f6780'


@lru_cache(maxsize=1)
def moreland_brief_transition(root):
    return pr35_release_transition(root, MORELAND_BRIEF_BASE, MORELAND_BRIEF_PINS,
                                   'MORELAND_BRIEF_GUARD_DIGEST', MORELAND_BRIEF_GUARD_DIGEST,
                                   successor=BELL_BRIEF_BASE,
                                   added=('_data/moreland_project_brief.html',))


BELL_BRIEF_BASE = 'b9a1e824db8a56e636681372331c3238c89ceeea'
BELL_BRIEF_PINS = {
    'phoenix/projects/25th-at-bell.html': '982cf58354afaa6a8243d7154f9e7e8f3e79f90e8fc7fe38ce96a5d7bc1acd0d',
    'scripts/city_layout.py': 'bd16e198994ff105f0d623992c825f6832f9638edae67d20e579921a2ebb8ca1',
    'scripts/test-phoenix-index.mjs': 'a62673c6fbde88edb91381ea4e54919dd4517bdc04f37c5b2c2c8084f8878405',
}
BELL_BRIEF_GUARD_DIGEST = 'e88d601d7dd3352606649ad07f4bb317bc304057826350b694abeb0074d847aa'


@lru_cache(maxsize=1)
def bell_brief_transition(root):
    return pr35_release_transition(root, BELL_BRIEF_BASE, BELL_BRIEF_PINS,
                                   'BELL_BRIEF_GUARD_DIGEST', BELL_BRIEF_GUARD_DIGEST,
                                   successor=PHOENIX_QUESTIONS_BASE)


PHOENIX_QUESTIONS_BASE = '78aaeb7c9da0614030d48b516181e3c2d98172fb'
PHOENIX_QUESTIONS_PINS = {
    '_data/phoenix_question_cards.json': '4d3d1a177e90b3be3c747816bdc1430b76ced4ae2ee6680e536a3bd225dc4445',
    'assets/phoenix-connections.css': '96d5dff4859dbe2295a580b1bbe9f3702e26c46659e06b49233776c9e6d2d312',
    'assets/phoenix-questions-print.js': '6b006f041b5c4b1f02718d78928f5119646378f0f30cea4ce6ff125a7acba084',
    'phoenix/questions.html': '1fc599f75093148428a0e5e2b4697dfc6481fce30b5241f080431c163e226e26',
    'scripts/_phoenix_question_cards.py': 'f6538611f3249be89d4d5a46e471d1d1197ea237c2e369359833bfbb334f33ba',
    'scripts/build-phoenix-connections.py': 'c4e8981cb9809b36fbedd2c3604592f653970ed8c43f822b650698706fdc2072',
    'scripts/check-org-search.py': '2431a9276f093441eceed72258a6c6d1b91cfd3acee1de259bb86c46f47af562',
    'scripts/org_search_preservation.py': '82e46e6f94f690f6ba801270173d493a55238a258157d3254edbf4d9045ed4e8',
}
PHOENIX_QUESTIONS_GUARD_DIGEST = '799cc7cdf41ec8688669ccd22cd89ac513f1999c20414fe5c2120f765a7c28d1'


@lru_cache(maxsize=1)
def phoenix_questions_transition(root):
    return pr35_release_transition(root, PHOENIX_QUESTIONS_BASE, PHOENIX_QUESTIONS_PINS,
                                   'PHOENIX_QUESTIONS_GUARD_DIGEST', PHOENIX_QUESTIONS_GUARD_DIGEST,
                                   successor=PR114_LIBRARY_BASE,
                                   added=('_data/phoenix_question_cards.json', 'assets/phoenix-questions-print.js',
                                          'scripts/_phoenix_question_cards.py'))


# Exact #114 Library successor on the post-#116 main baseline. This leaves the
# Phoenix Questions transition pinned at its deployed #116 result and admits
# only the reviewed Library output, generator, reader assertions, and guard.
PR114_LIBRARY_BASE = 'a0f40c6bd4a60a6fa03290b33004800afcafa417'
PR114_LIBRARY_PINS = {
    'library.html': 'b69ed75bbc3c843fb197c27c06cb22e264664355cb7edf175fdbd16e8202e8d7',
    'scripts/build-regional-editions.py': 'cb634ba98485fbcf3da3f60542e1c7303e5012029adb95c192f20aeac498a16b',
    '.github/reader-qa/reader-upgrade-library.mjs': 'd3badd3d005b3eaa66edef4ed0d5654f788daec489fa29c5e336f74c0be71f26',
}
PR114_LIBRARY_GUARD_DIGEST = 'eadf1c545ae875ee714f9f39ec9527e5d2731589d778417549975131fe89542f'

PHOENIX_CARDS_BASE = '3af6dd4a4e67b6ca2cd8f2ecc825332a7bbc19b5'
PHOENIX_CARDS_PINS = {'scripts/test-list-browser.mjs': '2509a2b2df0d7e6f16ed1f8c5539ad1fe7bbb816582bdd6a9ef02e681a92c327', '.github/reader-qa/project-cards-q016.py': '0c9e8a8fdbb68d1e91c1bd0889cb75d8f98695ebfa5cb550fe83c0852766cc03', 'assets/category-search-data.js': '91b5032b182ade76ed4619f9cb3a9d34a13d4fd378d18ef37068f67fb138005f', 'data/category-search.json': '92d6c7cefc2fee6d0e42aa2eef5920e5c0fb472fca7f3df9ac954fa81efd781c', 'data/phoenix-connections.json': 'a0c4aae667200084314531dc1582440742dcbf4f23f2b17316bf250339e3d47f', 'data/phoenix-records.json': '4878aa72bfcafbd244ccc4345b365a127d45e577f5a28d6cfca23fe49f858bab', 'data/phoenix-source-metadata.json': '52f92b7759d9c2ec7e38dbb486a51e7695f30b16a0eb972059aa142e2e99509c', 'phoenix/index.html': 'b843a4fa53e2d115ea9ba1ee39c6b0df1c65c055dfd9e3ded727d36a8723f0e3', 'phoenix/projects.html': '82c208eb50f674a4999958e1bcaacb61183545678876ed31d580dcf6b70b0b92', 'phoenix/records.html': '9df3ba3b63d4d8e3ccf933bf12d1fcceedfc862c10c7284e22b4d8030f7186fd', 'scripts/build-phoenix-connections.py': 'c2c038d2fa40d7ed95ea2171312ca25edecc5ee80ae8901f617b1abd762cccb9', 'scripts/build-phoenix-records.py': 'acd50e312ece6b8093c4466ef885a7964e372a824d2283225f88a9d12649a49f', 'scripts/check-phoenix-records.py': 'e13f7af73dbd1383c486130af117bdd1dbc8305db2ed791731e6d847b891d689', 'scripts/test-category-search.cjs': '40bf123d33963499d3c150b5d59958be40dc6b44d5c5686214a505072f3a19cc', 'scripts/test-phoenix-filters.mjs': '00c1d45a3a11da582534014464c974ed4face73ef26ead236577bcc532bf15f1', 'scripts/test-phoenix-index.mjs': 'c8d6c65656e58dc451e93445d50290d9985182d4f072e26746f993673c673e01', '.github/reader-qa/reader-upgrade-search.mjs': 'c680389363e515bb7e9782b1d2fcc68beb3bc66c26246243f254249f2300c74f', 'assets/phoenix-records.js': '8e6cf231a44e49b3219bf466fb666be9102e7820d38c447e9b2394c7f1050abe', 'phoenix/records.html': 'd5ff12b33853dafd9af4ca3abd415e686afbbbe64cb6d648b2ee7a573fe6af28', 'scripts/test-funding-framework.mjs': '361904d1f11c8febb42987808255d7dca13d913927329166ab0102c19ff96869', '.github/reader-qa/project-cards-r5.json': 'aabbe058d5af72c92e873d62310f8ca4e675a2ae2867162fc786dd3b3ba721b8', 'scripts/build-regional-editions.py': 'd9957c8e8c2be66e93bed24e172c5f90a68131925780122513872e33d1693c8e', 'scripts/check-regional-editions.py': '4484168bbd94cecdf618fe2a17a42a12be714b3bffc00e821dd75bc213a506ae', 'archive-phoenix.html': '2500cfd7bae11e89d669e7f8aaeced7ec9cab8e4d6694cf4c5679654acf5b3cc'}
PHOENIX_CARDS_GUARD_DIGEST = '9affe407b0aeb6b80d4f5757802e59ea199d45b54e0314acce3b87f1675c5725'


@lru_cache(maxsize=1)
def phoenix_cards_transition(root):
    successor = PHOENIX_FUNDING_BASE if has_reviewed_phoenix_funding(root) else None
    return pr35_release_transition(root, PHOENIX_CARDS_BASE, PHOENIX_CARDS_PINS,
                                   'PHOENIX_CARDS_GUARD_DIGEST', PHOENIX_CARDS_GUARD_DIGEST,
                                   successor=successor)


@lru_cache(maxsize=1)
def pr114_library_transition(root):
    return pr35_release_transition(root, PR114_LIBRARY_BASE, PR114_LIBRARY_PINS,
                                   'PR114_LIBRARY_GUARD_DIGEST', PR114_LIBRARY_GUARD_DIGEST,
                                   successor=PHOENIX_CARDS_BASE)





@lru_cache(maxsize=1)
def pr35_s07_transition(root):
    pr35_s07_date_transition(root)
    return pr35_release_transition(root, PR35_S07_BASE, PR35_S07_PINS,
                                   'PR35_S07_GUARD_DIGEST', PR35_S07_GUARD_DIGEST,
                                   successor=PR35_S07_DATE_BASE)


def pr35_s07_predecessor(root, name):
    if name in pr35_s07_transition(root):
        return subprocess.check_output(['git', 'show', PR35_S07_BASE + ':' + name], cwd=root)
    return pr35_s07_date_predecessor(root, name)


HELP80_BASE = '61878dedafc6e9b4eb7b33e55e55d9d941c19f5a'
HELP80_PINS = {
    '.github/reader-qa/pr35-current-a4.json': 'bd0075206557249cab4e54cc6215c8cd9028467bfc05578d86074098a173d416',
    '.github/reader-qa/project-cards-q016.py': 'b69cb14fc85f170a8a09d814e7e1ce0ae3887be966e9720dd48db5e3049236f9',
    '.github/reader-qa/reader-upgrade-help.mjs': 'e8500b8e99f1b8fd0446cb37b61f739f199540c0d28e039f28ca8cd34b9d1efd',
    '.github/workflows/reader-tools-qa.yml': 'f3d1b624940f70f9547e88553b30db629bf219b7bc1cc0cb8dc95b190c3cd0c6',
    'assets/search-index.js': 'db97f3e2a95f53542c465c18deb8d0a52b6d81ea553229d3b96f4a2e4ef33ca7',
    'data/search-coverage.json': '2b6d19e2e72d4ff26770c5e3164425613baccdba9dfa99d048c43bcb45c9fe84',
    'housing-help.html': 'cc88cd09e0c791bf4db6a58d027218b93f900821451e02e30d76ceec3239b903',
    'phoenix/housing-help.html': '0ee4a7a2046baa861f355a6bb8429fe1e19ef9a9ba03638bc03d8cde49428fb6',
}
HELP80_GUARD_DIGEST = '0a15e0cef12b2111613e7a0ba4d7fb296bb330d177a76223e092e02f37afb3c3'


@lru_cache(maxsize=1)
def help80_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', HELP80_BASE, 'HEAD')
    pr35_s07_transition(root)
    expected = HELP80_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only', HELP80_BASE, PR35_S07_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected Housing Help paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert git('diff', '--summary', HELP80_BASE, PR35_S07_BASE, '--').decode().strip() == 'create mode 100644 .github/reader-qa/reader-upgrade-help.mjs', 'Unexpected Housing Help file modes'
    for name, digest in (HELP80_PINS | {CONTACT_GUARD: HELP80_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = pr35_s07_predecessor(root, name)
        if name == '.github/workflows/reader-tools-qa.yml':
            opinion_step = (b'      - name: Verify Daily Star opinion placements on narrow screens\n'
                            b'        run: node scripts/test-opinion-placements.mjs\n')
            if opinion_step in content:
                assert content.count(opinion_step) == 1
                content = content.replace(opinion_step, b'', 1)
        if name == CONTACT_GUARD:
            literal = f"HELP80_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1, name
            content = content.replace(literal, b"HELP80_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed Housing Help bytes', name)
    for name in ('feed.xml', 'data/feed-editorial.json', 'data/publication-history.json'):
        content = atom_alternate_predecessor_bytes(root) if name == 'feed.xml' else (root / name).read_bytes()
        assert content == git('show', HELP80_BASE + ':' + name), ('Housing Help changed publication history', name)
    return changed


def help80_predecessor(root, name):
    if name in help80_transition(root):
        return subprocess.check_output(['git', 'show', HELP80_BASE + ':' + name], cwd=root)
    return pr35_s07_predecessor(root, name)


@lru_cache(maxsize=1)
def atom_feed_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', ATOM_FEED_BASE, 'HEAD')
    help80_transition(root)
    expected = ATOM_FEED_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only', ATOM_FEED_BASE, HELP80_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected Atom restart paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert git('diff', '--summary', ATOM_FEED_BASE, HELP80_BASE, '--').decode().strip() == 'create mode 100644 data/feed-editorial.json', 'Unexpected Atom file modes'
    for name, digest in (ATOM_FEED_PINS | {CONTACT_GUARD: ATOM_FEED_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = help80_predecessor(root, name)
        if name == CONTACT_GUARD:
            literal = f"ATOM_FEED_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1, name
            content = content.replace(literal, b"ATOM_FEED_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed Atom restart bytes', name)
    for name in ('assets/search-index.js', 'data/search-coverage.json', 'assets/search-source-urls.js', 'data/publication-history.json'):
        assert help80_predecessor(root, name) == git('show', ATOM_FEED_BASE + ':' + name), ('Atom restart changed search or publication history', name)
    verify_atom_feed(root)
    return changed


def atom_feed_predecessor(root, name):
    if name in atom_feed_transition(root):
        return subprocess.check_output(['git', 'show', ATOM_FEED_BASE + ':' + name], cwd=root)
    return help80_predecessor(root, name)


@lru_cache(maxsize=1)
def audit_search_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', AUDIT_SEARCH_BASE, 'HEAD')
    atom_feed_transition(root)
    expected = AUDIT_SEARCH_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only',
                      AUDIT_SEARCH_BASE, ATOM_FEED_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected search audit paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert git('diff', '--summary', AUDIT_SEARCH_BASE, ATOM_FEED_BASE, '--').decode().strip() == (
        'create mode 100644 assets/category-link-targets.js'), 'Unexpected search audit file modes'
    for name, digest in (AUDIT_SEARCH_PINS | {CONTACT_GUARD: AUDIT_SEARCH_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = atom_feed_predecessor(root, name)
        if name == CONTACT_GUARD:
            literal = f"AUDIT_SEARCH_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1, name
            content = content.replace(literal, b"AUDIT_SEARCH_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed search audit bytes', name)
    return changed


def audit_search_predecessor(root, name):
    if name in audit_search_transition(root):
        return subprocess.check_output(['git', 'show', AUDIT_SEARCH_BASE + ':' + name], cwd=root)
    return atom_feed_predecessor(root, name)


@lru_cache(maxsize=1)
def dec02_phx_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', DEC02_PHX_BASE, 'HEAD')
    audit_search_transition(root)
    expected = DEC02_PHX_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only',
                      DEC02_PHX_BASE, AUDIT_SEARCH_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected December 2 Phoenix paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert not git('diff', '--summary', DEC02_PHX_BASE, AUDIT_SEARCH_BASE, '--'), 'Unexpected December 2 file modes'
    for name, digest in (DEC02_PHX_PINS | {CONTACT_GUARD: DEC02_PHX_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = audit_search_predecessor(root, name)
        if name == CONTACT_GUARD:
            literal = f"DEC02_PHX_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1
            content = content.replace(literal, b"DEC02_PHX_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed December 2 Phoenix bytes', name)
    return changed


def dec02_phx_predecessor(root, name):
    if hud_dec4_candidate(root) and name in HUD_DEC4_PINS:
        return subprocess.check_output(['git', 'show', HUD_DEC4_BASE + ':' + name], cwd=root)
    if name in dec02_phx_transition(root):
        return subprocess.check_output(['git', 'show', DEC02_PHX_BASE + ':' + name], cwd=root)
    return audit_search_predecessor(root, name)


DEC02_PIMA_BASE = 'a78b73df588ad18f42f3924d62371c4024153751'
DEC02_PIMA_PINS = {
    '.github/reader-qa/reader-upgrade-tracker.mjs': '0dcf20b5fa2678ecfac23c4052d387d2f33b9cc371d2503e275564c37e45c287',
    'hud-coc-funding-court-tracker.html': '6d063a74e10abce6832ad2e3713bcbf6308f9c08e7c77c2ba64c83af26e553ea',
    '.github/reader-qa/pima-bond.mjs': '6a1e77c8f30fba352b6ac999f1bb9fa6fce590fd35f1adfc4e3c1400b0a4c22b',
    '.github/reader-qa/pr35-current-a4.json': 'f5d9639275e6ed87fd4bdfce0a953409448d02698f7bca8715e59b633296ca14',
    '.github/reader-qa/project-cards-q016.py': '7afc2419316215e4882d1479ce5da6b0c9eed0b1ecef98249b712aa47f56ed86',
    '_data/research_updates_publication_order.json': 'efebffeceb12a4e4dff947e53a3a40bd6f6374004848d5395287913516bd6609',
    'assets/category-search-coverage.js': '39b34b128e5ac15c577122f39039feb081324a079195a67d1383c0db1377fc6e',
    'assets/category-search-data.js': '95eb01bb3337ac2209b396b97125c5269a46b4f5774b5e2c535d6731217053c1',
    'assets/search-index.js': 'de052146e11e7f843cc8440ee8b43c2ee493995918e1c805fd0a80b229840b1e',
    'assets/search-source-urls.js': 'b94b4409e3203a04fcc3f2634c1d7911559263656737907537205fb9d3e8b4d2',
    'data/category-search.json': '48252457750c4361fc68b91752e545f363ebad0c5167f63bfec8e25013737b96',
    'data/search-coverage.json': '626292427d6a7623d565d4e223eaa946fac37f88016fae64fa358c3c654cafaa',
    'research-updates-archive-2.html': '7be37c77290494f2a9347b510c3dc318ab2fb6082acffc32358526e717fb9ac1',
    'research-updates-archive-3.html': '98525f771a24ec256a9c9022a0b132c6907780d0adeb814b49b05cd1c39e232c',
    'research-updates-archive-4.html': '4c3fb20441968da3fd400305ee1dfdaad99445b1a704d35b5d9e6aac9962a72f',
    'research-updates-archive-5.html': '7d69af9eea53d64b185cee2435cff4bc871731df7208c126a17d14514cbaa626',
    'research-updates-archive-6.html': '7798e3a9d60825b27fa61797fd429017702431e233803983ac24fcc72dac771a',
    'research-updates-archive.html': '6eecdf961f18ae0b9040fa2dbc54204ae4834b236eb19378e922b16c9445bed4',
    'research-updates.html': '0aa22eddfd170d1746940a2b82733e1358fb3e15d11f3d41c2f3f3b30b12351e',
    'scripts/test-category-search.cjs': '46573341fb1ab5d31351a4c9f0fd7525d446b96df92f1b12665e2cdee61c6335',
    'scripts/test-search.cjs': '0991b2cfc3f8cfbce7e6e42f87adbe859e186fa5ae807010a0e5ba0e6fd3d328',
    'archive-tucson.html': 'ab2daff4c9b189fa0589cb6b996dca70dd90692e721206b0fb556649ede35f27',
    'scripts/check-regional-editions.py': '90a95eb85113f3fdf4170d8c84c71f1bf422d90d096a40ee5a26fcc2593bb5a7',
    'scripts/test-research-updates.mjs': '8a67fa211d199b1db6296a2787a8775c6c54d57e914254e0295ae8020fdbd3aa',
}
DEC02_PIMA_GUARD_DIGEST = '32d260797467c8ca00e51f851c98b0ce092410504e6d95823cf769d1f2f862ba'


@lru_cache(maxsize=1)
def dec02_pima_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', DEC02_PIMA_BASE, 'HEAD')
    dec02_phx_transition(root)
    expected = DEC02_PIMA_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only',
                      DEC02_PIMA_BASE, DEC02_PHX_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected December 2 Pima paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert not git('diff', '--summary', DEC02_PIMA_BASE, DEC02_PHX_BASE, '--'), 'Unexpected December 2 file modes'
    for name, digest in (DEC02_PIMA_PINS | {CONTACT_GUARD: DEC02_PIMA_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = dec02_phx_predecessor(root, name)
        if name == CONTACT_GUARD:
            literal = f"DEC02_PIMA_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1
            content = content.replace(literal, b"DEC02_PIMA_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed December 2 Pima bytes', name)
    return changed


def dec02_pima_predecessor(root, name):
    if name in pr114_library_transition(root):
        return subprocess.check_output(['git', 'show', DEC02_PIMA_BASE + ':' + name], cwd=root)
    if name in dec02_pima_transition(root):
        return subprocess.check_output(['git', 'show', DEC02_PIMA_BASE + ':' + name], cwd=root)
    return dec02_phx_predecessor(root, name)


@lru_cache(maxsize=1)
def reader_upgrade_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', READER_UPGRADE_BASE, 'HEAD')
    dec02_pima_transition(root)
    expected = READER_UPGRADE_PINS.keys() | {CONTACT_GUARD}
    changed = set(git('diff', '--no-renames', '--name-only', READER_UPGRADE_BASE, DEC02_PIMA_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected reader upgrade paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed reader upgrade untracked files'
    assert git('diff', '--summary', READER_UPGRADE_BASE, DEC02_PIMA_BASE, '--').decode().strip() == (
        'create mode 100644 .github/reader-qa/reader-upgrade-catalogs.mjs\n create mode 100644 .github/reader-qa/reader-upgrade-library.mjs\n create mode 100644 .github/reader-qa/reader-upgrade-search.mjs\n create mode 100644 .github/reader-qa/reader-upgrade-tracker.mjs'
    ), 'Unexpected reader upgrade modes'
    for name, digest in (READER_UPGRADE_PINS | {CONTACT_GUARD: READER_UPGRADE_GUARD_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        content = dec02_pima_predecessor(root, name)
        if name == CONTACT_GUARD:
            literal = f"READER_UPGRADE_GUARD_DIGEST = '{digest}'".encode()
            assert content.count(literal) == 1, name
            content = content.replace(literal, b"READER_UPGRADE_GUARD_DIGEST = '<reviewed>'")
        assert hashlib.sha256(content).hexdigest() == digest, ('Unreviewed reader upgrade bytes', name)
    return changed


def reader_upgrade_predecessor(root, name):
    if name in reader_upgrade_transition(root):
        return subprocess.check_output(['git', 'show', READER_UPGRADE_BASE + ':' + name], cwd=root)
    return dec02_pima_predecessor(root, name)


@lru_cache(maxsize=1)
def hamc_cutoff_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', HAMC_CUTOFF_BASE, 'HEAD')
    reader_upgrade_transition(root)
    expected = HAMC_CUTOFF_PINS.keys() | HAMC_CUTOFF_QA_PINS.keys() | {CONTACT_GUARD, HAMC_CUTOFF_Q016_ADAPTER}
    changed = set(git('diff', '--no-renames', '--name-only', HAMC_CUTOFF_BASE, READER_UPGRADE_BASE, '--').decode().splitlines())
    assert changed == expected, ('Unexpected HAMC cutoff paths', sorted(changed ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed HAMC cutoff untracked files'
    assert git('diff', '--summary', HAMC_CUTOFF_BASE, READER_UPGRADE_BASE, '--').decode().strip() == (
        'create mode 100644 .github/reader-qa/hamc-cutoff.mjs'
    ), 'Unexpected HAMC cutoff modes'
    for name, digest in (HAMC_CUTOFF_PINS | HAMC_CUTOFF_QA_PINS | {HAMC_CUTOFF_Q016_ADAPTER: HAMC_CUTOFF_Q016_DIGEST}).items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111, name
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        assert hashlib.sha256(reader_upgrade_predecessor(root, name)).hexdigest() == digest, ('Unreviewed HAMC cutoff bytes', name)
    guard = reader_upgrade_predecessor(root, CONTACT_GUARD)
    literal = f"HAMC_CUTOFF_GUARD_DIGEST = '{HAMC_CUTOFF_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"HAMC_CUTOFF_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == HAMC_CUTOFF_GUARD_DIGEST, 'Unreviewed HAMC cutoff guard'
    return changed


def hamc_cutoff_predecessor(root, name):
    if name in hamc_cutoff_transition(root):
        return subprocess.check_output(['git', 'show', HAMC_CUTOFF_BASE + ':' + name], cwd=root)
    return reader_upgrade_predecessor(root, name)


@lru_cache(maxsize=1)
def pr35_q016_wrap_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', PR35_Q016_WRAP_BASE, 'HEAD')
    hamc_cutoff_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', PR35_Q016_WRAP_BASE, HAMC_CUTOFF_BASE, '--').decode().splitlines())
    assert changed == PR35_Q016_WRAP_PINS.keys() | {CONTACT_GUARD}, ('Unexpected Q016 wrapping paths', changed)
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed Q016 wrapping untracked files'
    assert not git('diff', '--summary', PR35_Q016_WRAP_BASE, HAMC_CUTOFF_BASE, '--'), 'Unexpected Q016 wrapping modes'
    for name, digest in PR35_Q016_WRAP_PINS.items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        assert hashlib.sha256(git('show', HAMC_CUTOFF_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed Q016 wrapping bytes', name)
    guard = git('show', HAMC_CUTOFF_BASE + ':' + CONTACT_GUARD)
    literal = f"PR35_Q016_WRAP_GUARD_DIGEST = '{PR35_Q016_WRAP_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"PR35_Q016_WRAP_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == PR35_Q016_WRAP_GUARD_DIGEST, 'Unreviewed Q016 wrapping guard'
    return changed


@lru_cache(maxsize=1)
def pr35_a4_repair_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', PR35_A4_REPAIR_BASE, 'HEAD')
    pr35_q016_wrap_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', PR35_A4_REPAIR_BASE, PR35_Q016_WRAP_BASE, '--').decode().splitlines())
    assert changed == PR35_A4_REPAIR_PINS.keys() | {CONTACT_GUARD}, ('Unexpected PR35 A4 repair paths', changed)
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed PR35 A4 repair untracked files'
    assert not git('diff', '--summary', PR35_A4_REPAIR_BASE, PR35_Q016_WRAP_BASE, '--'), 'Unexpected PR35 A4 repair modes'
    for name, digest in PR35_A4_REPAIR_PINS.items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        assert hashlib.sha256(git('show', PR35_Q016_WRAP_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed PR35 A4 repair bytes', name)
    guard = git('show', PR35_Q016_WRAP_BASE + ':' + CONTACT_GUARD)
    literal = f"PR35_A4_REPAIR_GUARD_DIGEST = '{PR35_A4_REPAIR_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"PR35_A4_REPAIR_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == PR35_A4_REPAIR_GUARD_DIGEST, 'Unreviewed PR35 A4 repair guard'
    return changed


@lru_cache(maxsize=1)
def pr35_a4_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', PR35_A4_BASE, 'HEAD')
    pr35_a4_repair_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', PR35_A4_BASE, PR35_A4_REPAIR_BASE, '--').decode().splitlines())
    assert changed == PR35_A4_PINS.keys() | {CONTACT_GUARD}, ('Unexpected PR35 A4 diagnostic paths', changed)
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed PR35 A4 untracked files'
    summary = set(git('diff', '--summary', PR35_A4_BASE, PR35_A4_REPAIR_BASE, '--').decode().splitlines())
    assert summary == {' create mode 100644 .github/reader-qa/pr35-current-a4.json',
                       ' create mode 100644 .github/reader-qa/pr35-current-a4.mjs'}, ('Unexpected PR35 A4 modes', summary)
    for name, digest in PR35_A4_PINS.items():
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111
        assert git('ls-files', '--stage', '--', name).startswith(b'100644 '), name
        assert hashlib.sha256(git('show', PR35_A4_REPAIR_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed PR35 A4 bytes', name)
    guard = git('show', PR35_A4_REPAIR_BASE + ':' + CONTACT_GUARD)
    literal = f"PR35_A4_GUARD_DIGEST = '{PR35_A4_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"PR35_A4_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == PR35_A4_GUARD_DIGEST, 'Unreviewed PR35 A4 guard'
    return changed


@lru_cache(maxsize=1)
def session_search_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', SESSION_SEARCH_BASE, 'HEAD')
    pr35_a4_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', SESSION_SEARCH_BASE, PR35_A4_BASE, '--').decode().splitlines())
    assert changed == SESSION_SEARCH_PINS.keys() | {CONTACT_GUARD}, ('Unexpected Tucson search paths', changed)
    summary = set(git('diff', '--summary', SESSION_SEARCH_BASE, PR35_A4_BASE, '--').decode().splitlines())
    assert summary == {' create mode 100644 .github/reader-qa/tucson-session.json',
                       ' create mode 100644 .github/reader-qa/tucson-session.mjs'}, (
        'Unexpected Tucson search file mode change', summary)
    for name, digest in SESSION_SEARCH_PINS.items():
        assert hashlib.sha256(git('show', PR35_A4_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed Tucson search bytes', name)
    guard = git('show', PR35_A4_BASE + ':' + CONTACT_GUARD)
    literal = f"SESSION_SEARCH_GUARD_DIGEST = '{SESSION_SEARCH_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"SESSION_SEARCH_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == SESSION_SEARCH_GUARD_DIGEST, 'Unreviewed Tucson search guard'
    return changed


@lru_cache(maxsize=1)
def corrections_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', CORRECTIONS_BASE, 'HEAD')
    session_search_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', CORRECTIONS_BASE, SESSION_SEARCH_BASE, '--').decode().splitlines())
    assert changed == CORRECTIONS_PINS.keys() | {CONTACT_GUARD}, ('Unexpected corrections paths', changed)
    assert not git('diff', '--summary', CORRECTIONS_BASE, SESSION_SEARCH_BASE, '--'), 'Unexpected corrections file mode change'
    for name, digest in CORRECTIONS_PINS.items():
        assert hashlib.sha256(git('show', SESSION_SEARCH_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed corrections bytes', name)
    guard = git('show', SESSION_SEARCH_BASE + ':' + CONTACT_GUARD)
    literal = f"CORRECTIONS_GUARD_DIGEST = '{CORRECTIONS_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"CORRECTIONS_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == CORRECTIONS_GUARD_DIGEST, 'Unreviewed corrections guard'
    return changed


@lru_cache(maxsize=1)
def hamc_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', HAMC_BASE, 'HEAD')
    corrections_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', HAMC_BASE, CORRECTIONS_BASE, '--').decode().splitlines())
    assert changed == {HAMC_PAGE, CONTACT_GUARD}, ('Unexpected HAMC paths', changed)
    assert not git('diff', '--summary', HAMC_BASE, CORRECTIONS_BASE, '--'), 'Unexpected HAMC file mode change'
    assert hashlib.sha256(hamc_cutoff_predecessor(root, HAMC_PAGE)).hexdigest() == HAMC_PAGE_DIGEST, 'Unreviewed HAMC page'
    guard = git('show', CORRECTIONS_BASE + ':' + CONTACT_GUARD)
    literal = f"HAMC_GUARD_DIGEST = '{HAMC_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"HAMC_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == HAMC_GUARD_DIGEST, 'Unreviewed HAMC guard'
    return changed


@lru_cache(maxsize=1)
def contact_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    git('merge-base', '--is-ancestor', CONTACT_BASE, 'HEAD')
    hamc_transition(root)
    changed = set(git('diff', '--no-renames', '--name-only', CONTACT_BASE, HAMC_BASE, '--').decode().splitlines())
    assert changed == CONTACT_PINS.keys() | {CONTACT_GUARD}, ('Unexpected Contact paths', changed)
    assert not git('diff', '--summary', CONTACT_BASE, HAMC_BASE, '--'), 'Unexpected Contact file mode change'
    for name, digest in CONTACT_PINS.items():
        assert hashlib.sha256(git('show', HAMC_BASE + ':' + name)).hexdigest() == digest, ('Unreviewed Contact bytes', name)
    guard = git('show', HAMC_BASE + ':' + CONTACT_GUARD)
    literal = f"CONTACT_GUARD_DIGEST = '{CONTACT_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1
    normalized = guard.replace(literal, b"CONTACT_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == CONTACT_GUARD_DIGEST, 'Unreviewed Contact guard'
    return changed


@lru_cache(maxsize=1)
def bond_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root, text=True).strip()

    assert git('rev-list', '--parents', '-n1', BOND_CONTENT).split() == [BOND_CONTENT, BOND_BASE]
    assert git('rev-parse', BOND_CONTENT + '^{tree}') == BOND_TREE
    contact_paths = contact_transition(root)
    changed = set(git('diff', '--name-only', BOND_CONTENT, CONTACT_BASE, '--').splitlines())
    assert changed == set(BOND_VALIDATION), ('Unexpected File 21039 validation paths', changed)
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unexpected untracked file'
    # Bind complete bytes and the Git mode even for the validation files. Normalize
    # only the one digest literal that authenticates this file as part of the set.
    digest = hashlib.sha256()
    for name in BOND_VALIDATION:
        path = root / name
        assert path.is_file() and not path.is_symlink() and not path.stat().st_mode & 0o111
        assert git('ls-files', '--stage', '--', name).startswith('100644 '), name
        data = (subprocess.check_output(['git', 'show', CONTACT_BASE + ':' + name], cwd=root)
                if name in contact_paths else
                subprocess.check_output(['git', 'show', SESSION_SEARCH_BASE + ':' + name], cwd=root)
                if name in session_search_transition(root) else hamc_cutoff_predecessor(root, name))
        if name == 'scripts/site_inspection_preservation.py':
            literal = ("BOND_VALIDATION_DIGEST = '" + BOND_VALIDATION_DIGEST + "'").encode()
            assert data.count(literal) == 1
            data = data.replace(literal, b"BOND_VALIDATION_DIGEST = '<reviewed>'")
        digest.update(name.encode() + b'\0' + hashlib.sha256(data).digest())
    assert digest.hexdigest() == BOND_VALIDATION_DIGEST, 'Unreviewed File 21039 validation bytes'
    return set(git('diff', '--name-only', BOND_BASE, BOND_CONTENT).splitlines()) | changed


# Exact site-audit successor. Verify every changed path and full replacement
# before supplying protected-main bytes to the historical release checks.
SITE_AUDIT_BASE = '85a9cdc86362fbd6bbab061b6cc5f6e919900940'
SITE_AUDIT_GUARD = 'scripts/site_inspection_preservation.py'
HOMEPAGE_ANALYTICS_BASE = '7e06cb2c9513552c7613b7094f4730dcc535dd72'
HOMEPAGE_ANALYTICS_CHANGES = {
    'index.html': (
        b'</body>',
        b'<script data-goatcounter="https://housingaccountabilityproject.goatcounter.com/count" '
        b'async src="https://gc.zgo.at/count.js"></script></body>',
    ),
    '.github/workflows/phoenix-records-qa.yml': (
        b"      - 'phoenix.html'\n",
        b"      - 'index.html'\n      - 'phoenix.html'\n",
    ),
}
SITE_AUDIT_PINS = {
    '.github/reader-qa/project-cards-q016.py': '074828e16cd881b633c0c4270ebe14014634a5af8d319000ccb3df20b3ec45a0',
    'archive-tucson.html': '0e697da22cb4a770ec2d29a6eb388ed2b0ad9642c3bb192ebc247d508aa9e735',
    'assets/category-search-data.js': '79e6c59ac8ce3356a497062f0a69a3889ac0d48194330a8ca3ad1882cc104ddf',
    'assets/search-index.js': '35928afeaa8ea0e30ddcc45158c9bcb05629a60ddd88c8256c8ad2f4932857e0',
    'assets/search-source-urls.js': '489d1e251deda6dd7e3313824998d81c53818c088c715e1fbd343f82e69148af',
    'data/category-search.json': '1f3918453a5db447f8e35c3a663b00425193dca24a7a706c02272bb970fcb908',
    'data/search-coverage.json': '616cdf6060cd0056363026d0855292a72b344e3f130d7fc301efa2d7cf8b21dd',
    'data/source-register.json': '6247b1da9b03472a3b47a8c2b9e90e815c82ddadaa455e09bbdbdf96bacbac77',
    'evidence.html': '6cb9fb7ba329626ebd60e0a34e43501874797ad3016e7e17defe5658bf98fb07',
    'findings.html': '0f2bfc2396b52c54192154f53ba86bd3b1d739971b9b3cfe568194a409c2633e',
    'housing-projects.html': '58f13b831f7de3c1be2d7eaf0fbc0b4e500f095d7cfdfc3b10e40fdfe2d4b917',
    'hud-coc-funding-court-tracker.html': 'b4487ca3274ef2f2134096928243604d042397a1ef7efc505e3683c0b944fd30',
    'phoenix/housing-help.html': '9d926077c1e4351d3fac8b0d30646a8b6401219c7f289f35ddb3ec76d6704b41',
    'phoenix/index.html': '5fbb2e099ffe16b55f1f0a8269cc926fff8a5f19744b5e03b97a90306b43afa9',
    'phoenix/search.html': '3d9b053014afa6af6474770d7f2c4c4b14eaaf105bc6732594a4e630a4c12c18',
    'scripts/test-search.cjs': '9c08cd03e69d80a485e0e9cda3e790e517cea8450228bd17099bfb6c49420f7c',
    'tucson.html': 'e4c8eb053d01b580afa5e639042cc004ee7bf6a4fdd5ccf1a47da30f899e4f97',
}


TUCSON_LISTENING_BASE = 'eef1988ae1fa847fb607b67985699de3d8d05a9c'
TUCSON_LISTENING_PINS = {
    '.github/reader-qa/project-cards-q016.py': '49df768e641a694a39fa538a3ba53c44103f2675a26481c581c8a17da85ea5f2',
    'assets/search-source-urls.js': 'd2062edf15fec48e785d717b0b1e9d244d185c30ec09249b397a221038083397',
    '.github/workflows/phoenix-records-qa.yml': '35eae065ca96d2c6160dc0eb171251a585bb5a9ebcb536f2144866cfd71f6679',
    'assets/search-index.js': '946b241de22e0e6b5dac973bed65c35445e4326a8cb09435e3efbfac498027f8',
    'data/search-coverage.json': 'eaede3b6aa7ad3353e98a8280f3d008d037c5699b8b0f4790a18aab6f3b8a310',
    'research-updates.html': 'c903fda7f0ce14dfaf30e4dfa9a844bda224fd7dcba621d6dac8dde61f8d33bb',
    'scripts/build-research-updates.py': '53ee21b343ff812417a5b977002bba8e42a82215b713790eb1fc0f98f0dc1bb9',
}


@lru_cache(maxsize=1)
def verify_tucson_listening_successor(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    bond_transition(root)
    git('merge-base', '--is-ancestor', TUCSON_LISTENING_BASE, BOND_BASE)
    changed = set(git('diff', '--no-renames', '--name-only', TUCSON_LISTENING_BASE, BOND_BASE,
                      '--').decode().splitlines())
    expected = TUCSON_LISTENING_PINS.keys() | {SITE_AUDIT_GUARD}
    assert changed == expected, ('Unexpected Tucson notice paths', sorted(changed ^ expected))
    assert not git('diff', '--summary', TUCSON_LISTENING_BASE, BOND_BASE, '--'), 'Unexpected Tucson notice mode change'
    for name, digest in TUCSON_LISTENING_PINS.items():
        assert hashlib.sha256(git('show', BOND_BASE + ':' + name)).hexdigest() == digest, (
            'Unreviewed Tucson notice bytes', name)
    return {name: git('show', TUCSON_LISTENING_BASE + ':' + name) for name in TUCSON_LISTENING_PINS}


@lru_cache(maxsize=1)
def verify_site_audit_successor(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)
    git('merge-base', '--is-ancestor', SITE_AUDIT_BASE, BOND_BASE)
    changed = set(git('diff', '--no-renames', '--name-only', SITE_AUDIT_BASE, BOND_BASE,
                      '--').decode().splitlines())
    tucson_prior = verify_tucson_listening_successor(root)
    changed -= tucson_prior.keys() - SITE_AUDIT_PINS.keys() - HOMEPAGE_ANALYTICS_CHANGES.keys()
    expected = set(SITE_AUDIT_PINS) | {SITE_AUDIT_GUARD}
    for name, (before, after) in HOMEPAGE_ANALYTICS_CHANGES.items():
        baseline = git('show', HOMEPAGE_ANALYTICS_BASE + ':' + name)
        assert baseline.count(before) == 1, ('Ambiguous homepage analytics baseline', name)
        assert tucson_prior.get(name, git('show', BOND_BASE + ':' + name)) == baseline.replace(before, after, 1), (
            'Unreviewed homepage analytics bytes', name)
    changed -= HOMEPAGE_ANALYTICS_CHANGES.keys()
    assert changed == expected, ('Unexpected site audit paths', sorted(changed ^ expected))
    assert not git('diff', '--summary', SITE_AUDIT_BASE, BOND_BASE, '--'), 'Unexpected site audit file mode change'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked files'
    for name, digest in SITE_AUDIT_PINS.items():
        assert hashlib.sha256(tucson_prior.get(name, git('show', BOND_BASE + ':' + name))).hexdigest() == digest, (
            'Unreviewed site audit bytes', name)
    return expected


@lru_cache(maxsize=1)
def project_card_transition(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root, text=True).strip()

    seal_path = root / R5_SEAL
    assert seal_path.is_file() and not seal_path.is_symlink() and not seal_path.stat().st_mode & 0o111
    seal = seal_path.read_bytes()
    assert re.fullmatch(rb'[0-9a-f]{40}\n', seal), 'Invalid project-card validation seal'
    qa = seal.decode().strip()
    assert git('rev-parse', R5_CONTENT + '^') == R5_BASE
    assert git('rev-parse', R5_CONTENT + '^{tree}') == R5_TREE
    assert git('rev-list', '--parents', '-n1', qa).split() == [qa, R5_CONTENT]
    qa_paths = set(git('diff', '--name-only', R5_CONTENT, qa).splitlines())
    assert qa_paths == R5_VALIDATION, ('Unexpected project-card validation scope', qa_paths ^ R5_VALIDATION)
    # The private review seal names the exact QA commit. Compare the whole checkout,
    # including file modes, to its tree. Only the one-line seal is added afterward.
    verify_site_audit_successor(root)
    subprocess.run(['git', 'diff', '--quiet', qa, SITE_AUDIT_BASE, '--', '.', ':(exclude)' + R5_SEAL],
                   cwd=root, check=True)
    assert git('ls-files', '--stage', '--', R5_SEAL).startswith('100644 '), 'Wrong seal mode'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked files'
    return set(git('diff', '--name-only', R5_BASE, qa).splitlines()) | {R5_SEAL}


def predecessor_bytes(root, name):
    if name in project_card_transition(root):
        return subprocess.check_output(['git', 'show', R5_BASE + ':' + name], cwd=root)
    if name in HOMEPAGE_ANALYTICS_CHANGES:
        return subprocess.check_output(['git', 'show', HOMEPAGE_ANALYTICS_BASE + ':' + name], cwd=root)
    if name in verify_site_audit_successor(root):
        return subprocess.check_output(['git', 'show', SITE_AUDIT_BASE + ':' + name], cwd=root)
    tucson_prior = verify_tucson_listening_successor(root)
    if name in tucson_prior:
        return tucson_prior[name]
    if name in bond_transition(root):
        return subprocess.check_output(['git', 'show', BOND_BASE + ':' + name], cwd=root)
    if name in contact_transition(root):
        return subprocess.check_output(['git', 'show', CONTACT_BASE + ':' + name], cwd=root)
    if name in corrections_transition(root):
        return subprocess.check_output(['git', 'show', CORRECTIONS_BASE + ':' + name], cwd=root)
    if name in pr35_a4_repair_transition(root):
        return subprocess.check_output(['git', 'show', PR35_A4_REPAIR_BASE + ':' + name], cwd=root)
    if name in pr35_q016_wrap_transition(root):
        return subprocess.check_output(['git', 'show', PR35_Q016_WRAP_BASE + ':' + name], cwd=root)
    prior = hamc_cutoff_predecessor(root, name)
    if name in phoenix_questions_transition(root):
        current = (root / name).read_bytes()
        if prior == current:
            return subprocess.check_output(['git', 'show', PHOENIX_QUESTIONS_BASE + ':' + name], cwd=root)
        return prior
    return prior


@lru_cache(maxsize=1)
def q016_transition(root):
    import json
    path = root / Q016_MANIFEST
    if not path.exists():
        return None
    manifest = json.loads(path.read_text())
    assert set(manifest) == {'schema', 'base', 'content', 'tree', 'files', 'validation_bindings'}
    assert (manifest['schema'], manifest['base'], manifest['content'], manifest['tree']) == (
        1, Q016_BASE, Q016_CONTENT, Q016_TREE), 'Wrong Q-016 transition identity'
    assert subprocess.check_output(['git', 'rev-parse', Q016_CONTENT + '^{tree}'], cwd=root,
        text=True).strip() == Q016_TREE
    assert set(manifest['files']) == Q016_FILES, 'Wrong Q-016 content scope'
    for name, pins in manifest['files'].items():
        assert set(pins) == {'before', 'after'}
        for key, revision in (('before', Q016_BASE), ('after', Q016_CONTENT)):
            expected = subprocess.check_output(['git', 'show', revision + ':' + name], cwd=root)
            assert hashlib.sha256(expected).hexdigest() == pins[key], ('Wrong immutable source pin', name)
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == pins['after'], (
            'Unreviewed Q-016 content change', name)
    bindings = manifest['validation_bindings']
    assert frozenset(bindings) in Q016_PROFILES, 'Unreviewed validation profile'
    for name, digest in bindings.items():
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == digest, (
            'Unreviewed Q-016 validation bytes', name)
    changed = set(subprocess.check_output(['git', 'diff', '--name-only', RELEASE_BASE, R5_BASE, '--'],
        cwd=root, text=True).splitlines())
    expected = set(REVIEWED) | VALIDATION_PATHS | Q016_FILES | {Q016_MANIFEST} | set(bindings)
    assert changed == expected, ('Unexpected Q-016 transition paths', sorted(changed ^ expected))
    untracked = subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard'],
        cwd=root, text=True).splitlines()
    assert not untracked, ('Unreviewed untracked files', untracked)
    return expected


def released_source(root, name):
    transition = q016_transition(root)
    current = predecessor_bytes(root, name)
    if transition and (name in Q016_FILES or name == '.github/workflows/reader-tools-qa.yml'):
        current = subprocess.check_output(['git', 'show', Q016_BASE + ':' + name], cwd=root)
    if name not in REVIEWED:
        return current
    assert hashlib.sha256(current).hexdigest() == REVIEWED[name], (
        'Unreviewed inspection or search change', name)
    return subprocess.check_output(['git', 'show', RELEASE_BASE + ':' + name], cwd=root)



PHOENIX_FUNDING_BASE = '072f2cfd84493b224e48676d4f99eba34c3ba3c3'
PHOENIX_FUNDING_REVIEWED = '5b0dd19aeb621b6a23f079c20b5f2c27b48282a1'
PHOENIX_FUNDING_REVIEWED_TREE = '6365c64cdec72ee38970ceb1aae465c040a43ed2'
PHOENIX_FUNDING_SEARCH_OPTIONS_REVIEWED = 'b893a605aaad7c74a63534c287dca92aa63adf64'
PHOENIX_FUNDING_SEARCH_OPTIONS_BLOB = '2f1d888ccff49eec0c82cdeca3c8d2de4cef0fbb'
PHOENIX_FUNDING_CATEGORY_SEARCH_REVIEWED = 'f3eb5a29207070f9b46991a3acc63210cfeb0320'
PHOENIX_FUNDING_CATEGORY_SEARCH_BLOB = '4ee9d27199a47fcac306f7e8613f64a9d4077472'
PHOENIX_FUNDING_SEARCH_PINS = {
    'assets/category-search-data.js': '6c0bd2c08998469c2e9797ef6e79dc0eca4808fc3856a9828b4703f3f427c2ce',
    'data/category-search.json': 'b85b003915e5de34e5e473d3725efb282540f8f305a867163b85b1e7217aade3',
}
PHOENIX_FUNDING_Q016_REPAIR = {
    '.github/reader-qa/phoenix-funding-scope.mjs',
    '.github/reader-qa/project-cards-q016.py',
    'scripts/site_inspection_preservation.py',
    'scripts/test-search-options.mjs',
    'scripts/test-category-search.mjs',
}

# The two-region Phoenix funding audit shares search outputs with the Tucson
# card catalog. Admit only the exact reviewed Tucson card transition and its
# narrowly bounded Report 26-118 clarification successor.
TUCSON_CARDS_BASE = '4b69a76564f979ece067477073eedaf030a8f9f9'
TUCSON_CARDS_CANDIDATE = '90be58192c08b4ad71d302db62b3e6eb77c4e2a2'
TUCSON_CARDS_TREE = 'f4e09f9b409723139b7d7e4e0456bd383ab16ee1'
TUCSON_CARDS_APPROVED_HEAD = 'a290b18da5bd5b102d4d0d7055e77844787afc58'
TUCSON_CARDS_Q016_SEARCH_PINS = {
    'assets/search-index.js': '35b2c6eebb2de6c41d9216f3bcb53522588edfc4a205c1e1647b103f5ce30d65',
    'assets/search-source-urls.js': '6902c1745a2289bb89f16034fba6d6b33dfd52bca3fd041dc4942a71c566635d',
    'data/search-coverage.json': 'c1b65b38b14292a13a9f0fde6c9db8c39baa95024c1057c75d01b5d38daa9cf1',
}
TUCSON_CARDS_Q016_PATH = '.github/reader-qa/project-cards-q016.py'
TUCSON_CARDS_Q016_REVIEWED_BLOB = '9612c25b37a7e3d1536d1f5ebcbc88e0d9010d3a'
TUCSON_CARDS_Q016_FINAL_SHA256 = '238a5dbfdf05464aef110c3fbca691751947025d3eeb7f65fc78da189df7adbb'
TUCSON_CARDS_CRAYCROFT_FIXTURE = '.github/reader-qa/pr35-current-a4.json'
TUCSON_CARDS_CRAYCROFT_OUTPUT_PINS = {
    'assets/search-index.js': '35b2c6eebb2de6c41d9216f3bcb53522588edfc4a205c1e1647b103f5ce30d65',
    'assets/search-source-urls.js': '6902c1745a2289bb89f16034fba6d6b33dfd52bca3fd041dc4942a71c566635d',
    'data/search-coverage.json': 'c1b65b38b14292a13a9f0fde6c9db8c39baa95024c1057c75d01b5d38daa9cf1',
}
TUCSON_CARDS_CRAYCROFT_OLD_PINS = {
    'assets/search-index.js': '2a87ddce5f38a67301cb148b50a8d3b63f858c64d1c6e050b2604da1e523f72c',
    'assets/search-source-urls.js': 'd194b8107d817cab7bdb974ca7df3f09a392990696db5bab294addcad671208e',
}
TUCSON_CARDS_PATHS = frozenset((
    '.github/reader-qa/project-cards-r5.json',
    '.github/reader-qa/project-cards-r5.mjs',
    'assets/search-index.js',
    'assets/search-source-urls.js',
    'data/search-coverage.json',
    'housing-projects.html',
))
TUCSON_CARDS_CONTENT_PATHS = frozenset((
    '.github/reader-qa/project-cards-r5.json',
    'assets/search-index.js',
    'assets/search-source-urls.js',
    'housing-projects.html',
))
TUCSON_CARDS_GUARD_PATHS = frozenset((
    '.github/reader-qa/project-cards-q016.py',
    TUCSON_CARDS_CRAYCROFT_FIXTURE,
    'scripts/site_inspection_preservation.py',
    'scripts/test-tucson-card-preservation.py',
))
TUCSON_CARDS_REFINEMENT_PATHS = TUCSON_CARDS_CONTENT_PATHS | TUCSON_CARDS_GUARD_PATHS

# A separate, already-reviewed Phoenix card candidate was prepared directly
# after the deployed Tucson merge. Allow only that exact commit and its exact
# four-file tree as an additive follow-up to the Tucson preservation chain.
PHOENIX_CARDS_REVIEWED_BASE = 'f6dbf74cb833b817653efe168b0b044a66cdfc88'
PHOENIX_CARDS_REVIEWED_CANDIDATE = '150bdefa03a5ffd2db5a5722fe7ea17674e54c81'
PHOENIX_CARDS_REVIEWED_TREE = '70b4ef8b2dc4458f841bd048bd9806863d239aa1'
PHOENIX_CARDS_REVIEWED_PATHS = frozenset((
    '.github/reader-qa/project-cards-r5.mjs',
    'data/phoenix-connections.json',
    'phoenix/projects.html',
    'scripts/build-phoenix-connections.py',
))
PHOENIX_GIRASOL_VISIBILITY_BASE = 'e65045ed6856ddd73c755a2d6d5a76ad079df771'
PHOENIX_GIRASOL_VISIBILITY_CANDIDATE = 'ee6b2b694f92ce3afbcc436b65345227691696e4'
PHOENIX_GIRASOL_VISIBILITY_TREE = '2f24d7c0d72f05aac2510e1f31bd9158ca98e619'
PHOENIX_GIRASOL_VISIBILITY_PATHS = frozenset((
    'phoenix/projects.html',
    'scripts/city_reader_guide.py',
))
PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_BASE = 'f5afce1d58c17501ef67cc6711997619c3080f55'
PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE = '29a7ab1737c6d5affbad4b85b243c178ab060a9a'
PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_TREE = 'f272b70ccd370ab7864d64fac25fea67ce50a810'
PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_PATHS = frozenset((
    'phoenix/projects.html',
    'scripts/city_reader_guide.py',
    'scripts/site_inspection_preservation.py',
))
TUCSON_CARDS_SEARCH_IDS = frozenset((
    'housing-projects.html#project-pub-003',
    'housing-projects.html#sugar-hill-on-stone',
))
TUCSON_CARDS_SOURCE_KEYS = frozenset((
    'housing-projects.html',
    'housing-projects.html#catalog-title',
    'housing-projects.html#project-pub-003',
    'housing-projects.html#search-scope',
    'housing-projects.html#sugar-hill-on-stone',
))
TUCSON_CARDS_REPORT_URL = 'https://www.azauditor.gov/sites/default/files/2026-10/26-118_Report.pdf#page=88'
TUCSON_CARDS_CITY_AWARD_URL = ('https://www.tucsonaz.gov/Departments/Housing-and-Community-Development/'
                               'HCD-News/El-Rinc%C3%B3n-Awarded-2.5-Million-in-Low-Income-Housing-Tax-Credits')


def tucson_search_record_delta(before, after, expected=TUCSON_CARDS_SEARCH_IDS):
    """Require shared search to change exactly the two Tucson card IDs."""
    def records(content):
        rows = json.loads(content.decode('utf-8').split('=', 1)[1].rstrip(';\n'))['records']
        # Historical entries may reuse anchors; include title and history in identity.
        result = {(row['url'], row['title'], row.get('historical', False)): row for row in rows}
        assert len(result) == len(rows), 'Duplicate shared search identity'
        return result
    old, new = records(before), records(after)
    assert old.keys() == new.keys(), 'Shared search IDs added or removed'
    changed = frozenset(key[0] for key in old if old[key] != new[key])
    assert changed == expected, (
        'Unexpected shared search record changes', sorted(changed ^ expected))
    return changed


def tucson_project_fixture_delta(before, after):
    """Allow only the reviewed Sugar Hill card and exact Milagro wording update."""
    from copy import deepcopy
    old, new = json.loads(before), json.loads(after)
    assert old.keys() == new.keys(), 'Project-card regions added or removed'
    assert old['phoenix/projects.html'] == new['phoenix/projects.html'], 'Phoenix fixture changed'
    old_t, new_t = old['housing-projects.html'], new['housing-projects.html']
    assert old_t['order'] == new_t['order'], 'Tucson card IDs added, removed or reordered'
    changed_filters = frozenset(k for k in old_t['filters'] if old_t['filters'][k] != new_t['filters'][k])
    assert changed_filters == frozenset(('sugar-hill-on-stone',)), (
        'Unexpected Tucson filter changes', sorted(changed_filters ^ frozenset(('sugar-hill-on-stone',))))
    changed_cards = frozenset(k for k in old_t['cards'] if old_t['cards'][k] != new_t['cards'][k])
    assert changed_cards == frozenset(('sugar-hill-on-stone',)), (
        'Unexpected Tucson card changes', sorted(changed_cards ^ frozenset(('sugar-hill-on-stone',))))
    assert set(new_t.get('additional_cases', {})) == {'project-pub-003'}, 'Unexpected Tucson additional case'
    milagro = new_t['additional_cases']['project-pub-003']
    exact_claim = ('The Arizona Auditor General lists $20,736,770 in federal 9% low-income housing tax credits '
                   'over ten years for 63 LIHTC units in its 2022 table.')
    exact_paragraph = (
        exact_claim + ' ( Report 26-118, Table 5, PDF p. 88 ). '
        'The City’s August 15, 2025 announcement separately identifies HOME-ARP and State and Local Fiscal '
        'Recovery Funds (SLFRF) as City loan sources. It reports $20.7 million total development cost, '
        'primarily financed by $18.2 million in LIHTC, and does not state project-specific HOME-ARP or SLFRF '
        'loan amounts or draws. These distinct measures do not establish a verified spending total. The Auditor '
        'General’s 63 LIHTC-unit count does not resolve the separate 63/66 apartment-count difference. · City '
        'funding and project-cost report'
    )
    assert milagro['fields'][7].startswith(exact_claim + ' The City separately identifies HOME-ARP'), 'Milagro funding passage changed unexpectedly'
    assert milagro['paragraphs'][3] == exact_paragraph, 'Milagro source passage changed unexpectedly'
    assert 'Report 26-118, Table 5, PDF p. 88' in milagro['paragraphs'][3]
    assert '$2.5 million' not in json.dumps(milagro, ensure_ascii=False), 'Disputed Milagro figure remains'
    assert '$20,736,770' in json.dumps(milagro, ensure_ascii=False)
    assert 'State 9%' not in json.dumps(milagro, ensure_ascii=False) and 'State tax credits' not in json.dumps(milagro, ensure_ascii=False), 'Separate State-credit claim remains'
    assert ['Report 26-118, Table 5, PDF p. 88', TUCSON_CARDS_REPORT_URL] in milagro['links']
    assert not any(row[1] == TUCSON_CARDS_CITY_AWARD_URL for row in milagro['links']), (
        'Disputed City award source remains on Milagro card')
    return frozenset(('sugar-hill-on-stone', 'project-pub-003'))


def tucson_craycroft_fixture_delta(before, after):
    """Permit only the approved shared-search outputs in the Craycroft QA fixture."""
    old, new = json.loads(before), json.loads(after)
    assert old.keys() == new.keys(), 'Craycroft fixture structure changed'
    for key in old.keys() - {'publicPins'}:
        assert old[key] == new[key], ('Craycroft records, links or query changed', key)
    old_pins, new_pins = old['publicPins'], new['publicPins']
    assert old_pins.keys() | {'data/search-coverage.json'} == new_pins.keys(), (
        'Craycroft public pin set changed unexpectedly')
    changed = frozenset(k for k in old_pins if old_pins[k] != new_pins.get(k))
    assert changed == frozenset(TUCSON_CARDS_CRAYCROFT_OLD_PINS), (
        'Unexpected Craycroft public pins changed', sorted(changed ^ frozenset(TUCSON_CARDS_CRAYCROFT_OLD_PINS)))
    assert all(old_pins[k] == digest for k, digest in TUCSON_CARDS_CRAYCROFT_OLD_PINS.items()), (
        'Craycroft baseline pins changed')
    expected_pins = {**old_pins, **TUCSON_CARDS_CRAYCROFT_OUTPUT_PINS}
    assert new_pins == expected_pins, 'Craycroft fixture does not pin only the exact approved search outputs'
    return frozenset(TUCSON_CARDS_CRAYCROFT_OUTPUT_PINS)


LARIAT_CRAYCROFT_FIXTURE_BASE = '3ac520ee9d0b111d90a28282b0bf19b7c4a07b65'
LARIAT_CRAYCROFT_FIXTURE_BASE_BLOB = '2850d51b9b104121962bc09b67edf069532eca4c'
LARIAT_CRAYCROFT_FIXTURE_PREVIOUS_PINS = {
    'assets/search-index.js': '35b2c6eebb2de6c41d9216f3bcb53522588edfc4a205c1e1647b103f5ce30d65',
    'assets/search-source-urls.js': '6902c1745a2289bb89f16034fba6d6b33dfd52bca3fd041dc4942a71c566635d',
    'data/search-coverage.json': 'c1b65b38b14292a13a9f0fde6c9db8c39baa95024c1057c75d01b5d38daa9cf1',
}
LARIAT_CRAYCROFT_FIXTURE_PINS = {
    'assets/search-index.js': '730b17afc76fa6bf10bda9dc976aeef5de2c90b6190420f52e1c8a68363a5f79',
    'assets/search-source-urls.js': 'aaae5a984bbdf2cc6e08d4ff0e1ed4f7a9b64ff7cca89da81b96b717f6b00285',
    'data/search-coverage.json': '32576285e59c3b8709a2c41a4f44513618ccb4ae4bd9779dec7bf2fac8422d8a',
}


def lariat_craycroft_fixture_delta(before, after):
    """Permit exactly the three current Lariat search-output pins in A4."""
    old, new = json.loads(before), json.loads(after)
    assert old.keys() == new.keys(), 'Craycroft fixture structure changed'
    for key in old.keys() - {'publicPins'}:
        assert old[key] == new[key], ('Protected Craycroft fixture content changed', key)
    old_pins, new_pins = old['publicPins'], new['publicPins']
    assert old_pins.keys() == new_pins.keys(), 'Craycroft pin set changed'
    assert {key: old_pins[key] for key in LARIAT_CRAYCROFT_FIXTURE_PREVIOUS_PINS} == (
        LARIAT_CRAYCROFT_FIXTURE_PREVIOUS_PINS), 'Craycroft predecessor pins changed'
    expected = {**old_pins, **LARIAT_CRAYCROFT_FIXTURE_PINS}
    assert new_pins == expected, 'Craycroft fixture does not pin only the exact Lariat outputs'
    return frozenset(LARIAT_CRAYCROFT_FIXTURE_PINS)


def verify_reviewed_phoenix_cards(root):
    """Admit the exact reviewed cards and pinned Girasol visibility follow-up."""
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    assert git('rev-parse', PHOENIX_CARDS_REVIEWED_CANDIDATE + '^').decode().strip() == PHOENIX_CARDS_REVIEWED_BASE
    assert git('rev-parse', PHOENIX_CARDS_REVIEWED_CANDIDATE + '^{tree}').decode().strip() == PHOENIX_CARDS_REVIEWED_TREE
    git('merge-base', '--is-ancestor', PHOENIX_CARDS_REVIEWED_CANDIDATE, 'HEAD')
    visibility_paths = frozenset()
    reviewed_revision = PHOENIX_CARDS_REVIEWED_CANDIDATE
    if subprocess.run(['git', 'merge-base', '--is-ancestor', PHOENIX_GIRASOL_VISIBILITY_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        assert git('rev-parse', PHOENIX_GIRASOL_VISIBILITY_CANDIDATE + '^').decode().strip() == PHOENIX_GIRASOL_VISIBILITY_BASE
        assert git('rev-parse', PHOENIX_GIRASOL_VISIBILITY_CANDIDATE + '^{tree}').decode().strip() == PHOENIX_GIRASOL_VISIBILITY_TREE
        visibility_paths = frozenset(git('diff', '--no-renames', '--name-only',
                                         PHOENIX_GIRASOL_VISIBILITY_BASE,
                                         PHOENIX_GIRASOL_VISIBILITY_CANDIDATE, '--').decode().splitlines())
        assert visibility_paths == PHOENIX_GIRASOL_VISIBILITY_PATHS, (
            'Unexpected Girasol visibility follow-up paths',
            sorted(visibility_paths ^ PHOENIX_GIRASOL_VISIBILITY_PATHS))
        visibility_paths |= PHOENIX_GIRASOL_VISIBILITY_PATHS
        reviewed_revision = PHOENIX_GIRASOL_VISIBILITY_CANDIDATE
    if subprocess.run(['git', 'merge-base', '--is-ancestor', PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        assert git('rev-parse', PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE + '^').decode().strip() == PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_BASE
        assert git('rev-parse', PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE + '^{tree}').decode().strip() == PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_TREE
        git('merge-base', '--is-ancestor', PHOENIX_GIRASOL_VISIBILITY_CANDIDATE,
            PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE)
        followup_paths = frozenset(git('diff', '--no-renames', '--name-only',
                                       PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_BASE,
                                       PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE, '--').decode().splitlines())
        assert followup_paths == PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_PATHS, (
            'Unexpected Girasol visibility correction paths',
            sorted(followup_paths ^ PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_PATHS))
        visibility_paths |= followup_paths
        reviewed_revision = PHOENIX_GIRASOL_VISIBILITY_FOLLOWUP_CANDIDATE
    changed = frozenset(git('diff', '--no-renames', '--name-only', PHOENIX_CARDS_REVIEWED_BASE,
                            PHOENIX_CARDS_REVIEWED_CANDIDATE, '--').decode().splitlines())
    assert changed == PHOENIX_CARDS_REVIEWED_PATHS, (
        'Unexpected reviewed Phoenix card paths', sorted(changed ^ PHOENIX_CARDS_REVIEWED_PATHS))
    for name in PHOENIX_CARDS_REVIEWED_PATHS:
        assert (root / name).read_bytes() == git('show', reviewed_revision + ':' + name), (
            'Reviewed Phoenix card bytes changed', name)
    for name in visibility_paths - {'scripts/site_inspection_preservation.py'}:
        if name == 'scripts/site_inspection_preservation.py':
            continue
        assert (root / name).read_bytes() == git('show', reviewed_revision + ':' + name), (
            'Reviewed Girasol visibility bytes changed', name)
    return PHOENIX_CARDS_REVIEWED_PATHS | visibility_paths


def verify_tucson_cards_candidate(root):
    """Verify the Tucson candidate at its last matching historical main."""
    from copy import deepcopy
    from lxml import etree, html
    from pathlib import Path
    import tempfile
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)
    # Later approved releases added paths after the Tucson follow-up was
    # reviewed. Validate that historical chain at OPINION_BASE, then validate
    # the current Lariat delta separately against its exact current-main base.
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LARIAT_PR122_BASE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        verify_lariat_pr122_successor(root)
        assert git('rev-parse', TUCSON_CARDS_CANDIDATE + '^{tree}').decode().strip() == TUCSON_CARDS_TREE
        historical_paths = set(git('diff', '--no-renames', '--name-only',
                                   TUCSON_CARDS_BASE, TUCSON_CARDS_CANDIDATE, '--').decode().splitlines())
        assert historical_paths == TUCSON_CARDS_PATHS, (
            'Tucson historical receipt changed', sorted(historical_paths ^ TUCSON_CARDS_PATHS))
        return historical_paths | verify_current_tucson_stage_scope(root)
    assert git('rev-parse', TUCSON_CARDS_CANDIDATE + '^').decode().strip() == TUCSON_CARDS_BASE
    assert git('rev-parse', TUCSON_CARDS_CANDIDATE + '^{tree}').decode().strip() == TUCSON_CARDS_TREE
    git('merge-base', '--is-ancestor', TUCSON_CARDS_CANDIDATE, 'HEAD')
    git('merge-base', '--is-ancestor', TUCSON_CARDS_APPROVED_HEAD, 'HEAD')
    assert git('rev-parse', TUCSON_CARDS_APPROVED_HEAD + ':' + TUCSON_CARDS_Q016_PATH).decode().strip() == TUCSON_CARDS_Q016_REVIEWED_BLOB
    q016_bytes = (root / TUCSON_CARDS_Q016_PATH).read_bytes()
    q016_hash = hashlib.sha256(q016_bytes).hexdigest()
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LA_VICTORIA_RECORDS_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        expected_q016_hash = LA_VICTORIA_RECORDS_Q016_WRAPPER_SHA256
    else:
        expected_q016_hash = TUCSON_CARDS_Q016_FINAL_SHA256
    assert q016_hash == expected_q016_hash, 'Unreviewed Q-016 bridge update'
    reviewed_paths = frozenset(git('diff', '--name-only', TUCSON_CARDS_BASE,
                                   TUCSON_CARDS_CANDIDATE, '--').decode().splitlines())
    assert reviewed_paths == TUCSON_CARDS_PATHS, ('Unexpected reviewed Tucson paths', sorted(reviewed_paths ^ TUCSON_CARDS_PATHS))
    phoenix_paths = verify_reviewed_phoenix_cards(root)
    refinement = frozenset(git('diff', '--name-only', TUCSON_CARDS_CANDIDATE, 'HEAD', '--').decode().splitlines())
    expected_refinement = TUCSON_CARDS_REFINEMENT_PATHS | phoenix_paths
    assert refinement == expected_refinement, (
        'Unexpected Tucson correction paths', sorted(refinement ^ expected_refinement))
    expected_release = TUCSON_CARDS_PATHS | TUCSON_CARDS_GUARD_PATHS | phoenix_paths
    final_paths = frozenset(git('diff', '--name-only', TUCSON_CARDS_BASE, 'HEAD', '--').decode().splitlines())
    assert final_paths == expected_release, ('Unexpected release candidate paths', sorted(final_paths ^ expected_release))
    summary = git('diff', '--summary', TUCSON_CARDS_CANDIDATE, 'HEAD', '--').decode().splitlines()
    assert not any(' mode change ' in line for line in summary), 'Unexpected Tucson candidate mode change'
    assert git('ls-files', '--stage', '--', 'scripts/test-tucson-card-preservation.py').startswith(
        b'100644 '), 'Wrong Tucson preservation-test file mode'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    for name in expected_release:
        assert (root / name).read_bytes() == git('show', 'HEAD:' + name), ('Working tree differs from candidate', name)
    for name in TUCSON_CARDS_PATHS - TUCSON_CARDS_CONTENT_PATHS - phoenix_paths:
        assert (root / name).read_bytes() == git('show', TUCSON_CARDS_CANDIDATE + ':' + name), (
            'Unchanged reviewed file drifted', name)

    craycroft_before = git('show', TUCSON_CARDS_APPROVED_HEAD + ':' + TUCSON_CARDS_CRAYCROFT_FIXTURE)
    craycroft_after = (root / TUCSON_CARDS_CRAYCROFT_FIXTURE).read_bytes()
    tucson_craycroft_fixture_delta(craycroft_before, craycroft_after)

    before_index = git('show', TUCSON_CARDS_BASE + ':assets/search-index.js')
    reviewed_index = git('show', TUCSON_CARDS_CANDIDATE + ':assets/search-index.js')
    after_index = (root / 'assets/search-index.js').read_bytes()
    tucson_search_record_delta(before_index, after_index)
    tucson_search_record_delta(reviewed_index, after_index, frozenset((
        'housing-projects.html#project-pub-003',)))
    data = json.loads(after_index.decode('utf-8').split('=', 1)[1].rstrip(';\n'))
    milagro_search = next(r for r in data['records'] if r['url'] == 'housing-projects.html#project-pub-003')
    sugar_search = next(r for r in data['records'] if r['url'] == 'housing-projects.html#sugar-hill-on-stone')
    prior_data = json.loads(reviewed_index.decode('utf-8').split('=', 1)[1].rstrip(';\n'))
    prior_sugar = next(r for r in prior_data['records'] if r['url'] == 'housing-projects.html#sugar-hill-on-stone')
    assert sugar_search == prior_sugar, 'Sugar Hill search text changed in Milagro correction'
    exact_claim = ('The Arizona Auditor General lists $20,736,770 in federal 9% low-income housing tax credits '
                   'over ten years for 63 LIHTC units in its 2022 table.')
    assert exact_claim in milagro_search['text'], 'Milagro claim missing from generated search'
    assert '$20,736,770' in milagro_search['text']
    assert '$2.5 million' not in milagro_search['text'], 'Disputed amount remains in generated search'
    assert 'State 9%' not in milagro_search['text'] and 'State tax credits' not in milagro_search['text'], 'Separate State-credit claim remains in generated search'

    def parse_js(revision, path):
        return json.loads(git('show', revision + ':' + path).decode('utf-8').split('=', 1)[1].rstrip(';\n'))
    old_urls = parse_js(TUCSON_CARDS_BASE, 'assets/search-source-urls.js')
    new_urls = json.loads((root / 'assets/search-source-urls.js').read_text().split('=', 1)[1].rstrip(';\n'))
    changed_keys = frozenset(k for k in old_urls if old_urls[k] != new_urls[k])
    assert changed_keys == TUCSON_CARDS_SOURCE_KEYS, ('Unexpected source-map keys', sorted(changed_keys ^ TUCSON_CARDS_SOURCE_KEYS))
    reviewed_urls = parse_js(TUCSON_CARDS_CANDIDATE, 'assets/search-source-urls.js')
    assert set(reviewed_urls['housing-projects.html#project-pub-003']) - set(
        new_urls['housing-projects.html#project-pub-003']) == {TUCSON_CARDS_CITY_AWARD_URL}
    assert set(new_urls['housing-projects.html#project-pub-003']) - set(
        reviewed_urls['housing-projects.html#project-pub-003']) == {TUCSON_CARDS_REPORT_URL}
    assert TUCSON_CARDS_REPORT_URL in new_urls['housing-projects.html']

    old_coverage = json.loads(git('show', TUCSON_CARDS_BASE + ':data/search-coverage.json'))
    reviewed_coverage = git('show', TUCSON_CARDS_CANDIDATE + ':data/search-coverage.json')
    current_coverage = (root / 'data/search-coverage.json').read_bytes()
    assert current_coverage == reviewed_coverage, 'Unexpected coverage change in wording correction'
    new_coverage = json.loads(current_coverage)
    changes = [(a, b) for a, b in zip(old_coverage, new_coverage) if a != b]
    assert len(old_coverage) == len(new_coverage) and changes == [(
        {'page': 'housing-projects.html', 'records': 38, 'text_nodes': 620},
        {'page': 'housing-projects.html', 'records': 38, 'text_nodes': 626},
    )], 'Unexpected search coverage drift'

    old_page = html.fromstring(git('show', TUCSON_CARDS_BASE + ':housing-projects.html'))
    reviewed_page = html.fromstring(git('show', TUCSON_CARDS_CANDIDATE + ':housing-projects.html'))
    final_page = html.fromstring((root / 'housing-projects.html').read_bytes())
    def cards(doc):
        rows = doc.xpath('//*[@data-catalog-entry]')
        mapping = {row.get('id'): row for row in rows}
        assert len(mapping) == len(rows), 'Duplicate rendered card ID'
        return [row.get('id') for row in rows], mapping
    old_order, old_cards = cards(old_page)
    final_order, final_cards = cards(final_page)
    assert old_order == final_order, 'Rendered Tucson card IDs added, removed or reordered'
    changed = frozenset(k for k in old_cards if etree.tostring(old_cards[k], method='html') !=
                        etree.tostring(final_cards[k], method='html'))
    assert changed == frozenset(('project-pub-003', 'sugar-hill-on-stone')), (
        'Unexpected rendered Tucson cards', sorted(changed ^ frozenset(('project-pub-003', 'sugar-hill-on-stone'))))
    _, reviewed_cards = cards(reviewed_page)
    assert etree.tostring(reviewed_cards['sugar-hill-on-stone'], method='html') == etree.tostring(
        final_cards['sugar-hill-on-stone'], method='html'), 'Sugar Hill rendered card changed'
    old_card = reviewed_cards['project-pub-003']
    final_card = deepcopy(final_cards['project-pub-003'])
    old_funding = old_card.xpath('.//dl[contains(@class,"city-project-facts")]/div[dt="Funding record"]/dd')
    new_funding = final_card.xpath('.//dl[contains(@class,"city-project-facts")]/div[dt="Funding record"]/dd')
    assert len(old_funding) == len(new_funding) == 1
    new_funding[0].text = old_funding[0].text
    old_city_p = old_card.xpath('.//p[contains(.,"City 2022 LIHTC award reference")]')
    new_oag_p = final_card.xpath('.//p[contains(.,"Report 26-118, Table 5") and .//a[contains(@href,"26-118_Report.pdf")]]')
    assert len(old_city_p) == len(new_oag_p) == 1
    new_oag_p[0].getparent().replace(new_oag_p[0], deepcopy(old_city_p[0]))
    assert etree.tostring(old_card, method='html') == etree.tostring(final_card, method='html'), (
        'Milagro rendered card changed beyond the two funding passages and citation')

    old_fixture = git('show', TUCSON_CARDS_BASE + ':.github/reader-qa/project-cards-r5.json')
    reviewed_fixture = json.loads(git('show', TUCSON_CARDS_CANDIDATE + ':.github/reader-qa/project-cards-r5.json'))
    final_fixture_bytes = (root / '.github/reader-qa/project-cards-r5.json').read_bytes()
    tucson_project_fixture_delta(old_fixture, final_fixture_bytes)
    final_fixture = json.loads(final_fixture_bytes)
    reviewed_sugar = reviewed_fixture['housing-projects.html']['cards']['sugar-hill-on-stone']
    final_sugar = final_fixture['housing-projects.html']['cards']['sugar-hill-on-stone']
    assert final_sugar == reviewed_sugar, 'Sugar Hill fixture changed in Milagro correction'
    reviewed_milagro = reviewed_fixture['housing-projects.html']['additional_cases']['project-pub-003']
    final_milagro = final_fixture['housing-projects.html']['additional_cases']['project-pub-003']
    normalized = deepcopy(final_milagro)
    normalized['fields'][7] = reviewed_milagro['fields'][7]
    normalized['paragraphs'][3] = reviewed_milagro['paragraphs'][3]
    normalized['links'] = [reviewed_milagro['links'][i] if 'Report 26-118' in row[0] else row
                           for i, row in enumerate(normalized['links'])]
    assert normalized == reviewed_milagro, 'Milagro fixture changed beyond exact passages and citation'
    return set(TUCSON_CARDS_PATHS)


def has_reviewed_phoenix_funding(root):
    return subprocess.run(['git', 'merge-base', '--is-ancestor', PHOENIX_FUNDING_REVIEWED, 'HEAD'],
                          cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def verify_reviewed_phoenix_funding(root):
    def git(*args):
        return subprocess.check_output(['git', *args], cwd=root)

    assert has_reviewed_phoenix_funding(root), 'Missing reviewed Phoenix funding commit'
    assert git('rev-parse', PHOENIX_FUNDING_REVIEWED + '^{tree}').decode().strip() == PHOENIX_FUNDING_REVIEWED_TREE
    git('merge-base', '--is-ancestor', PHOENIX_FUNDING_BASE, PHOENIX_FUNDING_REVIEWED)
    git('merge-base', '--is-ancestor', PHOENIX_FUNDING_SEARCH_OPTIONS_REVIEWED, 'HEAD')
    name = 'scripts/test-search-options.mjs'
    assert git('rev-parse', PHOENIX_FUNDING_SEARCH_OPTIONS_REVIEWED + ':' + name).decode().strip() == PHOENIX_FUNDING_SEARCH_OPTIONS_BLOB, name
    assert git('rev-parse', 'HEAD:' + name).decode().strip() == PHOENIX_FUNDING_SEARCH_OPTIONS_BLOB, name
    assert git('hash-object', name).decode().strip() == PHOENIX_FUNDING_SEARCH_OPTIONS_BLOB, name
    git('merge-base', '--is-ancestor', PHOENIX_FUNDING_CATEGORY_SEARCH_REVIEWED, 'HEAD')
    name = 'scripts/test-category-search.mjs'
    assert git('rev-parse', PHOENIX_FUNDING_CATEGORY_SEARCH_REVIEWED + ':' + name).decode().strip() == PHOENIX_FUNDING_CATEGORY_SEARCH_BLOB, name
    assert git('rev-parse', 'HEAD:' + name).decode().strip() == PHOENIX_FUNDING_CATEGORY_SEARCH_BLOB, name
    assert git('hash-object', name).decode().strip() == PHOENIX_FUNDING_CATEGORY_SEARCH_BLOB, name

    def changed_paths(*revisions):
        return set(git('diff', '--no-renames', '--name-only', *revisions, '--').decode().splitlines())

    # Start with the immutable reviewed tree, then require the exact test repair,
    # Tucson card successor, and separately pinned Phoenix card follow-up.
    tucson_paths = verify_tucson_cards_candidate(root)
    expected = (changed_paths(PHOENIX_FUNDING_BASE, PHOENIX_FUNDING_REVIEWED) |
                PHOENIX_FUNDING_Q016_REPAIR | TUCSON_CARDS_GUARD_PATHS | tucson_paths)
    already_on_main = subprocess.run(
        ['git', 'merge-base', '--is-ancestor', PHOENIX_FUNDING_REVIEWED, 'origin/main'],
        cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if already_on_main:
        changed = expected
    else:
        changed = changed_paths(PHOENIX_FUNDING_BASE)
        assert changed == expected, ('Phoenix funding paths differ', sorted(expected - changed), sorted(changed - expected))
    for name, digest in PHOENIX_FUNDING_SEARCH_PINS.items():
        assert hashlib.sha256(git('show', PHOENIX_FUNDING_REVIEWED + ':' + name)).hexdigest() == digest, name
        if not already_on_main:
            assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest, (
                'Unreviewed Phoenix search bytes', name)
    expected_repair = (PHOENIX_FUNDING_Q016_REPAIR | TUCSON_CARDS_GUARD_PATHS |
                       tucson_paths | verify_reviewed_phoenix_cards(root))
    if already_on_main:
        repair = expected_repair
    else:
        repair = changed_paths(PHOENIX_FUNDING_REVIEWED)
        assert repair == expected_repair, ('Unexpected Phoenix funding repair paths', sorted(repair ^ expected_repair))
    summary = git('diff', '--summary', PHOENIX_FUNDING_REVIEWED, '--').decode().splitlines()
    assert not any(' mode change ' in line for line in summary), 'Unexpected Phoenix funding repair mode change'
    assert git('ls-files', '--stage', '--', 'scripts/test-tucson-card-preservation.py').startswith(
        b'100644 '), 'Wrong Tucson preservation-test file mode'
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    return changed


PHOENIX_FUNDING_CANDIDATE = '72854468bae61f635ad6c130a5c981ce9fb4cf57'
PHOENIX_FUNDING_CANDIDATE_TREE = '300680e68f063970b8525d9b73f43b9ca795f046'
PHOENIX_FUNDING_GUARD_PATHS = frozenset((
    '.github/reader-qa/phoenix-funding-scope.mjs',
    'scripts/fixtures/_nov19-approved-lists.json',
))


@lru_cache(maxsize=1)
def phoenix_funding_transition(root):
    if has_reviewed_phoenix_funding(root):
        phoenix_cards_transition(root)
        return verify_reviewed_phoenix_funding(root)
    if subprocess.run(['git', 'merge-base', '--is-ancestor', PHOENIX_FUNDING_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        return set()
    tree = subprocess.check_output(['git', 'rev-parse', PHOENIX_FUNDING_CANDIDATE + '^{tree}'],
                                  cwd=root, text=True).strip()
    assert tree == PHOENIX_FUNDING_CANDIDATE_TREE, 'Phoenix funding candidate tree changed'
    return set(PHOENIX_FUNDING_GUARD_PATHS)


def phoenix_girasol_la_victoria_transition(root):
    """Recognize only the separately reviewed Girasol/La Victoria candidate."""
    if subprocess.run(['git', 'merge-base', '--is-ancestor', PHOENIX_CARDS_REVIEWED_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        return set()
    return set(verify_reviewed_phoenix_cards(root))


HUD_DEC4_BASE = 'c4ede85f8235261c9e7509d257585c2d989952df'
HUD_DEC4_CONTENT_COMMIT = '511471b122d2570ed84becdc1295abd4c881ec3e'
HUD_DEC4_PINS = {
    'hud-coc-funding-court-tracker.html': '664a7bdb22d9394442a2eb3339053ce77175a3a728a49f4e8ac3b41616f7d735',
    '.github/reader-qa/reader-upgrade-tracker.mjs': 'c08a1a0bf1eb1f3458b1fecda608c33f957cd85776d1661306fa59054f1abb0d',
}
HUD_DEC4_GUARD_DIGEST = 'a1014f8d79d9d01dd3a054b9f046491dff5d70c675a9f147b8c8f2b505b15bf4'


def hud_dec4_candidate(root):
    return subprocess.run(
        ['git', 'merge-base', '--is-ancestor', HUD_DEC4_CONTENT_COMMIT, 'HEAD'],
        cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    ).returncode == 0


def hud_dec4_transition(root):
    """Admit only the saved Dec. 4 tracker update on current protected main."""
    if not hud_dec4_candidate(root):
        return set()
    git = lambda *args: subprocess.check_output(['git', *args], cwd=root)
    paths = set(HUD_DEC4_PINS)
    content_paths = set(git('diff', '--no-renames', '--name-only',
                            HUD_DEC4_BASE, HUD_DEC4_CONTENT_COMMIT, '--').decode().splitlines())
    assert content_paths == paths, ('Unexpected HUD content paths', sorted(content_paths ^ paths))
    assert not git('diff', '--summary', HUD_DEC4_BASE, HUD_DEC4_CONTENT_COMMIT, '--').strip(), 'HUD content mode change'
    for name, digest in HUD_DEC4_PINS.items():
        assert hashlib.sha256(git('show', HUD_DEC4_CONTENT_COMMIT + ':' + name)).hexdigest() == digest, name
        assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest, ('HUD working tree drift', name)
    guard = (root / CONTACT_GUARD).read_bytes()
    literal = f"HUD_DEC4_GUARD_DIGEST = '{HUD_DEC4_GUARD_DIGEST}'".encode()
    assert guard.count(literal) == 1, 'HUD guard self-pin missing'
    normalized = guard.replace(literal, b"HUD_DEC4_GUARD_DIGEST = '<reviewed>'")
    assert hashlib.sha256(normalized).hexdigest() == HUD_DEC4_GUARD_DIGEST, 'Unreviewed HUD preservation guard'
    historical_ref = 'HEAD'
    if subprocess.run(['git', 'merge-base', '--is-ancestor', HUD_DEC4_CONTENT_COMMIT, 'origin/main'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        historical_ref = 'origin/main'
    downstream = set(git('diff', '--name-only', HUD_DEC4_CONTENT_COMMIT, historical_ref, '--').decode().splitlines())
    assert downstream == {CONTACT_GUARD}, ('Unexpected test-only downstream paths', sorted(downstream ^ {CONTACT_GUARD}))
    all_paths = set(git('diff', '--name-only', HUD_DEC4_BASE, historical_ref, '--').decode().splitlines())
    expected = paths | {CONTACT_GUARD}
    assert all_paths == expected, ('Unexpected HUD release paths', sorted(all_paths ^ expected))
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked files'
    assert subprocess.run(['git', 'diff', '--quiet'], cwd=root).returncode == 0, 'Uncommitted tracked-file changes'
    assert subprocess.run(['git', 'diff', '--cached', '--quiet'], cwd=root).returncode == 0, 'Unreviewed staged changes'
    return expected


def verify_release(root):
    if hud_dec4_candidate(root) and subprocess.run(
            ['git', 'merge-base', '--is-ancestor', HUD_DEC4_CONTENT_COMMIT, 'origin/main'],
            cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0:
        # Audit the exact current main as the predecessor, then admit only the
        # two pinned HUD files and their preservation guard.
        import tempfile
        from pathlib import Path
        hud = hud_dec4_transition(root)
        with tempfile.TemporaryDirectory(prefix='hap-hud-dec4-history-') as directory:
            prior = Path(directory) / 'main'
            subprocess.run(['git', 'worktree', 'add', '--detach', str(prior), HUD_DEC4_BASE],
                           cwd=root, check=True, stdout=subprocess.DEVNULL)
            try:
                historical = verify_release(prior)
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(prior)],
                               cwd=root, check=True, stdout=subprocess.DEVNULL)
        return set(historical) | hud
    opinion = verify_opinion_successor(root)
    if opinion and subprocess.run(
            ['git', 'merge-base', '--is-ancestor', OPINION_APPROVED, 'origin/main'],
            cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode != 0:
        # Run the complete historical chain on the immutable predecessor tree.
        # The successor itself is checked byte-for-byte below, including output.
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory(prefix='hap-opinion-history-') as directory:
            prior = Path(directory) / 'main'
            subprocess.run(['git', 'worktree', 'add', '--detach', str(prior), OPINION_BASE],
                           cwd=root, check=True, stdout=subprocess.DEVNULL)
            try:
                historical = verify_release(prior)
            finally:
                subprocess.run(['git', 'worktree', 'remove', '--force', str(prior)],
                               cwd=root, check=True, stdout=subprocess.DEVNULL)
        return set(historical) | opinion
    changed = set(subprocess.check_output(
        ['git', 'diff', '--name-only', RELEASE_BASE, '--'], cwd=root, text=True).splitlines())
    expected = (opinion | q016_transition(root) | project_card_transition(root) |
                verify_site_audit_successor(root) | hud_dec4_transition(root) |
                HOMEPAGE_ANALYTICS_CHANGES.keys() |
                verify_tucson_listening_successor(root).keys() | bond_transition(root) |
                contact_transition(root) | hamc_transition(root) | corrections_transition(root) |
                session_search_transition(root) | pr35_a4_transition(root) |
                pr35_a4_repair_transition(root) | pr35_q016_wrap_transition(root) |
                hamc_cutoff_transition(root) | reader_upgrade_transition(root) |
                dec02_pima_transition(root) | dec02_phx_transition(root) |
                audit_search_transition(root) | atom_feed_transition(root) |
                help80_transition(root) | pr35_s07_transition(root) |
                pr35_s07_date_transition(root) | pr35_h07_transition(root) |
                master_lease_transition(root) | pr35_h06_transition(root) |
                pr35_p03_transition(root) |
                pr35_x03_transition(root) |
                pr35_n02_n03_transition(root) |
                pr35_s03_transition(root) |
                pr35_i04_transition(root) |
                pr35_i05_s09_transition(root) | tonight_bundle_transition(root) |
                tonight_test_transition(root) | tonight_search_options_transition(root) |
                abc_mainstream_transition(root) | dec4_audit_transition(root) |
                reader_recovery_transition(root) | atom_alternate_transition(root) |
                reader_dates_transition(root) | tucson_project_transition(root) |
                arizona_snapshot_transition(root) | phoenix_first_report_transition(root) |
                moreland_brief_transition(root) | bell_brief_transition(root) | phoenix_questions_transition(root) |
                pr114_library_transition(root) | phoenix_funding_transition(root) |
                phoenix_girasol_la_victoria_transition(root))
    assert changed == expected, ('Unexpected inspection release paths', sorted(changed ^ expected))
    for name, digest in VALIDATION_HASHES.items():
        assert hashlib.sha256(predecessor_bytes(root, name)).hexdigest() == digest, (
            "Unreviewed validation change", name)
    for name in REVIEWED:
        released_source(root, name)
    return expected


OPINION_BASE = '98eeaa973571a30be801603133cd7030a754be87'
OPINION_APPROVED = '400e17a220a2a57c84d516ba4cd17fa05dd0d2e2'
OPINION_APPROVED_PATHS = frozenset((
    '.github/workflows/reader-tools-qa.yml', 'about.html', 'research-updates.html',
    'scripts/build-reader-data.py', 'scripts/build-research-updates.py',
    'scripts/build-search-source-urls.py', 'scripts/test-opinion-placements.mjs',
))
OPINION_CORRECTION_PATHS = frozenset((
    'scripts/site_inspection_preservation.py', 'scripts/test-opinion-placements.mjs',
    '.github/reader-qa/project-cards-q016.py',
    'assets/category-search-data.js', 'data/category-search.json',
    'data/phoenix-records.json', 'data/phoenix-source-metadata.json',
    'phoenix/index.html', 'phoenix/questions.html', 'phoenix/records.html',
    'scripts/build-phoenix-records.py', 'scripts/check-phoenix-records.py',
    'scripts/test-category-search.cjs', 'scripts/test-phoenix-index.mjs',
    'scripts/test-phoenix-filters.mjs',
    'scripts/test-search-print.mjs', 'scripts/test-list-browser.mjs',
))
LA_VICTORIA_RECORDS_CANDIDATE = '83186e3c2f37a5618aa381a6da3b5c306ad129b3'
LA_VICTORIA_RECORDS_TREE = '34b8b1a3a73afb5d3ff2c5272ea1f11fcdad6d24'
LA_VICTORIA_RECORDS_Q016_WRAPPER_SHA256 = '0e830ef3835d70ddef02f8ecf69a8b66f8bc443d91bf546b06fe79287230a38a'
LA_VICTORIA_RECORDS_Q016_SEARCH_BEFORE = {
    'assets/category-search-data.js': '6c0bd2c08998469c2e9797ef6e79dc0eca4808fc3856a9828b4703f3f427c2ce',
    'data/category-search.json': 'b85b003915e5de34e5e473d3725efb282540f8f305a867163b85b1e7217aade3',
}
LA_VICTORIA_RECORDS_Q016_SEARCH_PINS = {
    'assets/category-search-data.js': 'd43e665044d1c6e94ea1e065279b8ff5423a4c299a7de6f227ac976be6197d78',
    'data/category-search.json': 'a05452fcf26dc283f3320a2de41906f0c74cbf696b288bb97306fae46d5a211a',
}
LA_VICTORIA_RECORDS_PATHS = frozenset((
    'assets/category-search-data.js', 'data/category-search.json',
    'data/phoenix-records.json', 'data/phoenix-source-metadata.json',
    'phoenix/index.html', 'phoenix/questions.html', 'phoenix/records.html',
    'scripts/build-phoenix-records.py', 'scripts/check-phoenix-records.py',
    'scripts/test-category-search.cjs',
    'scripts/test-search-print.mjs',
))
LA_VICTORIA_RECORDS_CORRECTION_HASHES = {
    'scripts/test-phoenix-index.mjs': '2f8d3334ed4849a6636aac256bb452f44d1625c70f644bcd2ba56ce89310ee58',
    'scripts/test-phoenix-filters.mjs': '2065774b0b9fb58ecbaa2b5b5e361891f0601b4160e327b6872ea91bff64733a',
    '.github/reader-qa/project-cards-q016.py': '0e830ef3835d70ddef02f8ecf69a8b66f8bc443d91bf546b06fe79287230a38a',
    'scripts/test-list-browser.mjs': 'eb9a297c320dd57911ad6d666784a82a4b547a8be2ad847b07cdf1a98a792b23',
}

# Exact post-#123 Lariat successor: admit the reviewed card and generated search
# outputs while keeping the opinion/release path guard closed to other edits.
LARIAT_PR122_BASE = '2981a08374492fb67bca37d4272ebb36a1c0f333'
LARIAT_PR122_SUCCESSOR = 'c4ede85f8235261c9e7509d257585c2d989952df'
LARIAT_PR122_PATHS = frozenset((
    '.github/reader-qa/project-cards-q016.py',
    '.github/reader-qa/project-cards-r5.json',
    '.github/reader-qa/pr35-current-a4.json',
    'assets/search-index.js',
    'assets/search-source-urls.js',
    'data/search-coverage.json',
    'housing-projects.html',
    'scripts/site_inspection_preservation.py',
    'scripts/test-tucson-card-preservation.py',
))
LARIAT_PR122_BLOBS = {
    '.github/reader-qa/project-cards-q016.py': 'edc96cad6267d507a8ca80395ede9fea50978db1',
    '.github/reader-qa/project-cards-r5.json': '969fc85aa86a07b11bfe50937b104c148bc15e96',
    'assets/search-index.js': '2c0b743a628fcb2d447b6f632c09831eefd162e8',
    'assets/search-source-urls.js': 'ff3bc25d152072a630c7c90fd054751e99c11053',
    'data/search-coverage.json': '13829f9f130696e8b435fef7617b15dab80d68aa',
    'housing-projects.html': '5895ec4685f8fb850492686b389cee72edaeb246',
    '.github/reader-qa/pr35-current-a4.json': 'ce700a8c3c0227fa53613da3cbf0b1269c9ab4f1',
    'scripts/test-tucson-card-preservation.py': '3982517fda06508ec79fdb6b42ce620b3fa092d1',
}


@lru_cache(maxsize=1)
def verify_lariat_pr122_successor(root):
    """Admit only the exact reviewed Lariat card and generated search tree."""
    git = lambda *args: subprocess.check_output(['git', *args], cwd=root)
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LARIAT_PR122_BASE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        return set()
    changed = set(git('diff', '--name-only', LARIAT_PR122_BASE, LARIAT_PR122_SUCCESSOR, '--').decode().splitlines())
    assert changed == LARIAT_PR122_PATHS, ('Unexpected Lariat successor paths', sorted(changed ^ LARIAT_PR122_PATHS))
    for name, blob in LARIAT_PR122_BLOBS.items():
        assert git('rev-parse', LARIAT_PR122_SUCCESSOR + ':' + name).decode().strip() == blob, ('Unreviewed Lariat content', name)
        assert (root / name).read_bytes() == git('show', 'HEAD:' + name), ('Lariat working tree drift', name)
    fixture_before = git('show', LARIAT_CRAYCROFT_FIXTURE_BASE + ':' + TUCSON_CARDS_CRAYCROFT_FIXTURE)
    assert git('rev-parse', LARIAT_CRAYCROFT_FIXTURE_BASE + ':' + TUCSON_CARDS_CRAYCROFT_FIXTURE).decode().strip() == LARIAT_CRAYCROFT_FIXTURE_BASE_BLOB
    fixture_after = git('show', LARIAT_PR122_SUCCESSOR + ':' + TUCSON_CARDS_CRAYCROFT_FIXTURE)
    assert lariat_craycroft_fixture_delta(fixture_before, fixture_after) == frozenset(LARIAT_CRAYCROFT_FIXTURE_PINS)
    summary = git('diff', '--summary', LARIAT_PR122_BASE, LARIAT_PR122_SUCCESSOR, '--').decode().splitlines()
    assert not any(' mode change ' in line for line in summary), 'Unexpected Lariat file mode change'
    return set(LARIAT_PR122_PATHS)


def verify_current_tucson_stage_scope(root):
    """Admit only a current-main, one-card stage/filter transition."""
    git = lambda *args: subprocess.check_output(['git', *args], cwd=root)
    head = git('rev-parse', 'HEAD').decode().strip()
    main_ref = 'origin/main'
    if subprocess.run(['git', 'rev-parse', '--verify', '--quiet', main_ref], cwd=root,
                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        base = git('merge-base', head, main_ref).decode().strip()
    else:
        parents = git('rev-list', '--parents', '-n', '1', head).decode().split()[1:]
        if not parents:
            return set()
        base = parents[0]

    changed = set(git('diff', '--no-renames', '--name-only', base, head, '--').decode().splitlines())
    page_path = 'housing-projects.html'
    fixture_path = '.github/reader-qa/project-cards-r5.json'
    if not {page_path, fixture_path} <= changed:
        return set()

    before_page = git('show', f'{base}:{page_path}')
    after_page = git('show', f'{head}:{page_path}')
    article = re.compile(rb'<article\b[^>]*\bid="([^"]+)"[^>]*\bdata-project-stages="([^"]*)"[^>]*>')
    before_stages = {match.group(1): match.group(2) for match in article.finditer(before_page)}
    after_stages = {match.group(1): match.group(2) for match in article.finditer(after_page)}
    if before_stages.keys() != after_stages.keys():
        return set()
    changed_cards = {key for key in before_stages if before_stages[key] != after_stages[key]}
    if len(changed_cards) != 1:
        return set()
    card_key, = changed_cards
    card_id = card_key.decode()
    old_tokens = before_stages[card_key].decode().split()
    new_tokens = after_stages[card_key].decode().split()
    if len(new_tokens) != len(old_tokens) + 1 or set(new_tokens) != set(old_tokens) | {'reported'}:
        return set()

    normalize = lambda content: re.sub(rb'(data-project-stages=")[^"]*(")', rb'\1<stages>\2', content)
    assert normalize(before_page) == normalize(after_page), 'Unexpected Tucson card wording or markup change'

    before_fixture = json.loads(git('show', f'{base}:{fixture_path}'))
    after_fixture = json.loads(git('show', f'{head}:{fixture_path}'))
    assert before_fixture.keys() == after_fixture.keys(), 'Tucson R5 fixture structure changed'
    old_page = before_fixture.get(page_path, {})
    new_page = after_fixture.get(page_path, {})
    assert old_page.keys() == new_page.keys(), 'Tucson R5 page fixture structure changed'
    old_cards, new_cards = old_page.get('cards', {}), new_page.get('cards', {})
    assert old_cards.keys() == new_cards.keys(), 'Tucson R5 card set changed'
    old_card, new_card = old_cards[card_id], new_cards[card_id]
    assert {**new_card, 'stages': old_card['stages']} == old_card, 'Tucson R5 card wording or expectations changed'
    expected_filters = dict(old_page['filters'])
    old_filter, new_filter = expected_filters[card_id], new_page['filters'][card_id]
    assert len(new_filter) == len(old_filter) and new_filter[:-1] == old_filter[:-1], (
        'Tucson R5 filter expectation changed unexpectedly')
    assert new_filter[-1].split() == old_filter[-1].split() + ['reported'], (
        'Tucson R5 stage filter does not match the card')
    assert new_card['stages'].split() == new_tokens, 'Tucson R5 stage value differs from the card'
    expected_filters[card_id] = new_filter
    assert expected_filters == new_page['filters'], 'Unrelated Tucson R5 filter expectation changed'
    expected_page = dict(old_page)
    expected_page['cards'] = dict(old_cards)
    expected_page['cards'][card_id] = new_card
    expected_page['filters'] = expected_filters
    assert expected_page == new_page, 'Unexpected Tucson R5 fixture change'
    expected_fixture = dict(before_fixture)
    expected_fixture[page_path] = expected_page
    assert after_fixture == expected_fixture, 'Unrelated R5 fixture content changed'

    expected_paths = {
        page_path, fixture_path,
        'scripts/site_inspection_preservation.py',
        'scripts/test-tucson-card-preservation.py',
    }
    assert changed == expected_paths, ('Unexpected current release-scope paths', sorted(changed ^ expected_paths))
    return expected_paths


def verify_opinion_successor(root):
    git = lambda *args: subprocess.check_output(['git', *args], cwd=root)
    if subprocess.run(['git', 'merge-base', '--is-ancestor', OPINION_APPROVED, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        return set()
    assert git('rev-parse', OPINION_APPROVED + '^').decode().strip() == '3cc11056f0dc06f96b10261c5a85be5e3873ff27'
    if subprocess.run(['git', 'merge-base', '--is-ancestor', OPINION_APPROVED, 'origin/main'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        historical = set(git('diff', '--no-renames', '--name-only', OPINION_BASE,
                             LARIAT_PR122_BASE, '--').decode().splitlines())
        historical_expected = OPINION_APPROVED_PATHS | OPINION_CORRECTION_PATHS
        assert historical == historical_expected, (
            'Unapproved historical opinion paths', sorted(historical ^ historical_expected))
        historical_correction = set(git('diff', '--no-renames', '--name-only',
                                        OPINION_APPROVED, LARIAT_PR122_BASE, '--').decode().splitlines())
        assert historical_correction == OPINION_CORRECTION_PATHS, (
            'Unapproved historical opinion correction paths',
            sorted(historical_correction ^ OPINION_CORRECTION_PATHS))
        return set(historical_expected)
    # Keep the original opinion scope test anchored to its historical main
    # revision; validate the later Lariat release as a separate exact delta.
    historical = set(git('diff', '--name-only', OPINION_BASE, LARIAT_PR122_BASE, '--').decode().splitlines())
    historical_expected = OPINION_APPROVED_PATHS | OPINION_CORRECTION_PATHS
    assert historical == historical_expected, ('Unapproved historical opinion paths', sorted(historical ^ historical_expected))
    historical_correction = set(git('diff', '--name-only', OPINION_APPROVED, LARIAT_PR122_BASE, '--').decode().splitlines())
    assert historical_correction == OPINION_CORRECTION_PATHS, ('Unapproved historical opinion correction paths', sorted(historical_correction ^ OPINION_CORRECTION_PATHS))
    lariat = verify_lariat_pr122_successor(root)
    changed = set(git('diff', '--name-only', OPINION_BASE, 'HEAD', '--').decode().splitlines())
    expected = historical_expected | lariat
    assert changed == expected, ('Unapproved opinion successor paths', sorted(changed ^ expected))
    correction = set(git('diff', '--name-only', OPINION_APPROVED, 'HEAD', '--').decode().splitlines())
    expected_correction = OPINION_CORRECTION_PATHS | lariat
    assert correction == expected_correction, ('Unapproved opinion correction paths', sorted(correction ^ expected_correction))
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LA_VICTORIA_RECORDS_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        candidate_tree = git('rev-parse', LA_VICTORIA_RECORDS_CANDIDATE + '^{tree}').decode().strip()
        assert candidate_tree == LA_VICTORIA_RECORDS_TREE, 'La Victoria Records candidate tree changed'
        for name in LA_VICTORIA_RECORDS_PATHS:
            assert git('show', 'HEAD:' + name) == git('show', LA_VICTORIA_RECORDS_CANDIDATE + ':' + name), (
                'La Victoria Records candidate content changed', name)
        for name, digest in LA_VICTORIA_RECORDS_CORRECTION_HASHES.items():
            assert hashlib.sha256(git('show', 'HEAD:' + name)).hexdigest() == digest, (
                'La Victoria Records assertion changed', name)
    assert not git('ls-files', '--others', '--exclude-standard'), 'Unreviewed untracked file'
    assert not git('diff', '--summary', OPINION_APPROVED, 'HEAD', '--').strip(), 'Opinion correction mode change'
    for name in expected:
        assert (root / name).read_bytes() == git('show', 'HEAD:' + name), ('Working tree differs from opinion successor', name)
    for name in OPINION_APPROVED_PATHS - OPINION_CORRECTION_PATHS:
        assert git('show', 'HEAD:' + name) == git('show', OPINION_APPROVED + ':' + name), (
            'Approved opinion wording or scope changed', name)
    return expected


def la_victoria_records_q016_search_transition(root):
    """Admit only the exact Phoenix category-search data generated by the reviewed record."""
    git = lambda *args: subprocess.check_output(['git', *args], cwd=root)
    if subprocess.run(['git', 'merge-base', '--is-ancestor', LA_VICTORIA_RECORDS_CANDIDATE, 'HEAD'],
                      cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        return {}
    assert git('rev-parse', LA_VICTORIA_RECORDS_CANDIDATE + '^{tree}').decode().strip() == LA_VICTORIA_RECORDS_TREE
    for name, before in LA_VICTORIA_RECORDS_Q016_SEARCH_BEFORE.items():
        prior = git('show', LA_VICTORIA_RECORDS_CANDIDATE + '^:' + name)
        current = git('show', 'HEAD:' + name)
        assert hashlib.sha256(prior).hexdigest() == before, ('Unexpected La Victoria search predecessor', name)
        assert hashlib.sha256(current).hexdigest() == LA_VICTORIA_RECORDS_Q016_SEARCH_PINS[name], (
            'Unexpected La Victoria search output', name)
    return dict(LA_VICTORIA_RECORDS_Q016_SEARCH_PINS)
