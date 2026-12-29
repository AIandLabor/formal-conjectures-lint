// Plain-English explanations for every fc-lint rule. Used as the built-in
// explanation and as the fallback when the AI explanation service is unavailable.
(function (root) {
  const EXPLANATIONS = {
    FC001: "Every formal-conjectures file must begin with the standard Apache 2.0 copyright header, and the owner line must read exactly \"Copyright YYYY The Formal Conjectures Authors.\" Copy the header from an existing file in the repository (or from this project's fixed example) and keep its text unchanged; list yourself in AUTHORS instead of the header.",
    FC002: "The copyright header's year must be a four-digit year such as 2025 or 2026. Replace the year on the \"Copyright ...\" line with the current four-digit year.",
    FC101: "The @[category ...] attribute names the kind of statement, and only five values are allowed: research open, research solved, textbook, API and test. Change the category to one of these, spelled exactly like that.",
    FC102: "Every theorem, lemma and example in a formal-conjectures file needs a @[category ...] attribute saying what kind of statement it is. Add something like @[category research open] (together with an AMS tag) directly above the declaration.",
    FC103: "A statement must have exactly one @[category ...] attribute, but this one has more than one. Remove the extra category attributes so only the correct one remains.",
    FC104: "AMS subject tags must be main subject codes from the Mathematics Subject Classification 2020, such as 5 (combinatorics), 11 (number theory) or 20 (group theory). Codes like 2, 4 or 99 are not main subjects. Replace the code with the MSC2020 code for the statement's area.",
    FC105: "Every statement should carry at least one @[AMS ...] tag naming its mathematical subject, for example @[AMS 11] for number theory. Add an AMS tag to the attribute list above the declaration.",
    FC106: "The same AMS subject code is listed more than once on this statement. Remove the duplicate so each code appears only once.",
    FC107: "The @[question] and @[question value] attributes mark statements posed as questions, and they only belong on problems categorised as research open or research solved. Either remove the question attribute or change the category to research open or research solved.",
    FC108: "A question attribute must be exactly @[question] (a yes/no question) or @[question value] (a question asking for a value). Rewrite the attribute in one of those two forms.",
    FC201: "Each file should start with a module docstring, written /-! ... -/, that introduces the problem. Add one after the imports, with a title and a short description.",
    FC202: "A file should have only one module docstring (/-! ... -/), but this file has more. Keep the first one and turn the later ones into plain block comments (/- ... -/).",
    FC203: "Statements categorised as research open, research solved or textbook need their own declaration docstring (/-- ... -/) explaining the statement in words. Add a /-- ... -/ comment directly above the declaration's attributes.",
    FC204: "This docstring is empty. Write a short description of the problem or statement inside it, or remove the empty docstring.",
    FC205: "A Markdown link in a docstring is malformed: the link text or URL is empty, the closing ) is missing, the URL contains a space, or it uses an unusual scheme. Write links as [text](https://example.org/page) with both parts filled in.",
    FC206: "The module docstring does not cite where the problem comes from. Add a *References:* list with a link to the source, such as the paper, Wikipedia page or erdosproblems.com entry.",
    FC207: "formal-conjectures uses Lean's module system: the file needs a line containing just \"module\" after the copyright header, and an \"@[expose] public section\" line before its declarations. Without them the declarations are private. Add the missing line or lines.",
    FC301: "admit is not allowed in formal-conjectures files. In conjecture statements, leave the proof as \"sorry\" instead; if the result is proved, give the actual proof.",
    FC302: "New axiom declarations are not allowed in formal-conjectures files, because they could assume the very thing being stated. Remove the axiom and state the claim as a theorem or lemma instead.",
    FC303: "The answer(...) syntax is deprecated. State a yes/no question as a plain proposition tagged @[question], or for a value question put the unknown in a definition named <theorem>.answer with value sorry, and tag the theorem @[question value].",
    FC304: "sorry may appear in proofs, or in the <name>.answer definition of a value question, but not in other definitions, which would be placeholder definitions. Fill in the definition properly, or rename it to <theorem>.answer if it is the unknown of a value question.",
    FC305: "This statement is tagged research open, but its proof does not contain sorry, so it may already be proved. If it is proved, change the category to research solved.",
    FC306: "This <name>.answer definition has no matching statement tagged @[question value]. Add @[question value] to the corresponding theorem, or check that the definition name matches the theorem name.",
    FC401: "Lean module names cannot start with a digit, so a file like OEIS/12345.lean must be built with guillemets around that part of the name. Use the lake build command shown in the note; the file itself does not need to change.",
    FC402: "OEIS files are named by their sequence number without leading zeros, for example 56777.lean rather than 056777.lean. Rename the file to drop the leading zeros."
  };
  root.FC_EXPLANATIONS = EXPLANATIONS;
  if (typeof module !== "undefined" && module.exports) module.exports = EXPLANATIONS;
})(typeof globalThis !== "undefined" ? globalThis : this);
