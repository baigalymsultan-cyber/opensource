// Built-in license fingerprints.
//
// licgrep is NOT a license parser. Each license is recognized by a set of
// verbatim fragments taken from its canonical text. After normalization
// (see lib/normalize.js) a fragment either appears in the text or it does
// not; coverage is the fraction of fragments found.
//
// `fragments` must ALL be present for full coverage. `absent` lists
// phrases that are NOT part of this license but appear in a close sibling
// (e.g. ISC vs 0BSD, BSD-2-Clause vs BSD-3-Clause); if any is found the
// candidate is excluded outright.
//
// Thresholds live in lib/detect.js: a text below the coverage threshold,
// or matching several fingerprints at once, is reported as
// "ambiguous: manual review required" — never guessed. A text that matches
// one fingerprint but carries substantially more (or different) text than
// the canonical license — e.g. an appended Commons Clause — is reported as
// "modified: manual review required" with the probable SPDX id.

/**
 * @typedef {Object} LicenseFingerprint
 * @property {string} id            SPDX identifier.
 * @property {number} expectedExtra Normalized characters of the canonical
 *   text NOT covered by fragments (title, preamble, clauses between
 *   fragments). Used by detect.js to tell a canonical long text from a
 *   canonical text with an appended/patched clause.
 * @property {string[]} fragments   Normalized phrases from the canonical text.
 * @property {string[]} [absent]    Phrases that rule this license out.
 */

/** @type {LicenseFingerprint[]} */
export const LICENSES = [
  {
    id: 'MIT',
    expectedExtra: 415,
    fragments: [
      'permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the software), to deal in the software without restriction',
      'including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the software',
      'the above copyright notice and this permission notice shall be included in all copies or substantial portions of the software',
      'liability, whether in an action of contract, tort or otherwise, arising from, out of or in connection with the software or the use or other dealings in the software',
    ],
  },
  {
    id: 'ISC',
    expectedExtra: 302,
    fragments: [
      'permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted',
      'the above copyright notice and this permission notice appear in all copies',
      'the author disclaims all warranties with regard to this software',
      'whether in an action of contract, negligence or other tortious action, arising out of or in connection with the use or performance of this software',
    ],
  },
  {
    id: '0BSD',
    expectedExtra: 373,
    fragments: [
      'permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted',
      'the author disclaims all warranties with regard to this software including all implied warranties of merchantability and fitness',
    ],
    // ISC adds a notice-retention clause that 0BSD does not have.
    absent: ['the above copyright notice and this permission notice appear in all copies'],
  },
  {
    id: 'BSD-2-Clause',
    expectedExtra: 696,
    fragments: [
      'redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met',
      'redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer',
      'redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution',
      'this software is provided by the copyright holders and contributors as is and any express or implied warranties',
    ],
    // The endorsement clause is BSD-3-Clause only.
    absent: ['may be used to endorse or promote products derived from this software'],
  },
  {
    id: 'BSD-3-Clause',
    expectedExtra: 701,
    fragments: [
      'redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met',
      'redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer',
      'redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution',
      'neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission',
      'this software is provided by the copyright holders and contributors as is and any express or implied warranties',
    ],
  },
  {
    id: 'Apache-2.0',
    expectedExtra: 9719,
    fragments: [
      'apache license version 2.0, january 2004',
      'hereby grants to you a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare derivative works of, publicly display, publicly perform, sublicense, and distribute the work',
      'non-exclusive, worldwide, royalty-free patent license to make, have made, use, offer to sell, sell, import, and otherwise transfer the work',
      'then any patent licenses granted to you under this license for that work shall terminate as of the date such litigation is filed',
    ],
  },
  {
    id: 'GPL-2.0',
    expectedExtra: 16838,
    fragments: [
      'gnu general public license version 2, june 1991',
      'everyone is permitted to copy and distribute verbatim copies of this license document, but changing it is not allowed',
      'this program is distributed in the hope that it will be useful, but without any warranty',
      'activities other than copying, distribution and modification are not covered by this license; they are outside its scope',
      'this license applies to any program or other work which contains a notice placed by the copyright holder saying it may be distributed under the terms of this general public license',
    ],
  },
  {
    id: 'GPL-3.0',
    expectedExtra: 33553,
    fragments: [
      'gnu general public license version 3, 19 november 2007',
      'everyone is permitted to copy and distribute verbatim copies of this license document, but changing it is not allowed',
      'to convey a work means any kind of propagation that enables other parties to make or receive copies',
      'no covered work shall be deemed part of an effective technological measure under any applicable law fulfilling obligations under article 11 of the wipo copyright treaty adopted on 20 december 1996',
      'you may make, run and propagate covered works that you do not convey, without conditions so long as your license otherwise remains in force',
    ],
  },
  {
    id: 'LGPL-2.1',
    expectedExtra: 25254,
    fragments: [
      'gnu lesser general public license version 2.1, february 1999',
      'library means a collection of software functions and/or data prepared so as to be conveniently linked with application programs',
      'this library is distributed in the hope that it will be useful, but without any warranty',
      'this is the first release of the lesser general public license',
      'under the terms of the gnu lesser general public license as published by the free software foundation',
    ],
  },
  {
    id: 'LGPL-3.0',
    expectedExtra: 7004,
    fragments: [
      'gnu lesser general public license version 3, 29 june 2007',
      'refers to version 3 of the gnu lesser general public license',
      'the library refers to a covered work governed by this license, other than an application or a combined work',
      'the combination of the two is legally speaking a combined work, a derivative of the original library',
    ],
  },
  {
    id: 'MPL-2.0',
    expectedExtra: 15323,
    fragments: [
      'mozilla public license version 2.0',
      'this source code form is subject to the terms of the mozilla public license, version 2.0',
      'exhibit a - source code form license notice',
      'inability to comply due to statute or regulation',
    ],
  },
  {
    id: 'Unlicense',
    expectedExtra: 686,
    fragments: [
      'this is free and unencumbered software released into the public domain',
      'anyone is free to copy, modify, publish, use, compile, sell, or distribute this software, either in source code form or as a compiled binary, for any purpose, commercial or non-commercial, and by any means',
      'in jurisdictions that recognize copyright laws, the author or authors of this software dedicate any and all copyright interest in the software to the public domain',
      'the software is provided as is, without warranty of any kind, express or implied',
    ],
  },
  {
    id: 'CC0-1.0',
    expectedExtra: 6845,
    fragments: [
      'cc0 1.0 universal',
      'the person who associated a work with this deed has dedicated the work to the public domain by waiving all of his or her rights to the work worldwide under copyright law',
      'no trademark or patent rights held by affirmers are waived, abandoned, surrendered, licensed or otherwise affected',
      'makes no warranties or representations about the work',
    ],
  },
  {
    id: 'BSL-1.0',
    expectedExtra: 962,
    fragments: [
      'boost software license',
      'to use, reproduce, display, distribute, execute, and transmit the software, and to prepare derivative works of the software',
      'must be included in all copies of the software, in whole or in part, and all derivative works of the software',
      'in no event shall the authors or copyright holders be liable for any claim, damages or other liability',
    ],
  },
];

/** SPDX ids of every built-in fingerprint, in table order. */
export const KNOWN_LICENSE_IDS = LICENSES.map((l) => l.id);
