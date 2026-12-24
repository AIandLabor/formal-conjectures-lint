"""Tests for fc_lint. Run with: python3 -m unittest discover -s tests -v"""

import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import fc_lint  # noqa: E402

HEADER = """/-
Copyright 2026 The Formal Conjectures Authors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    https://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-/
"""

BODY = """module

public import FormalConjecturesUtil

/-!
# Twin prime conjecture

*References:*
- [Twin primes](https://en.wikipedia.org/wiki/Twin_prime)
-/

@[expose] public section

namespace TwinPrimes

/-- Are there infinitely many primes $p$ such that $p + 2$ is prime? -/
@[category research open, question, AMS 11]
theorem twin_primes :
    {p : Nat | Nat.Prime p /\\ Nat.Prime (p + 2)}.Infinite := by
  sorry

end TwinPrimes
"""

GOOD = HEADER + BODY
PATH = "FormalConjectures/Wikipedia/TwinPrimes.lean"


def codes(src, path=PATH):
    return [d.code for d in fc_lint.lint_source(src, path).diagnostics]


def diags(src, path=PATH, code=None):
    ds = fc_lint.lint_source(src, path).diagnostics
    return [d for d in ds if code is None or d.code == code]


class GoodFileTests(unittest.TestCase):
    def test_good_file_has_no_findings(self):
        self.assertEqual(codes(GOOD), [])

    def test_2025_header_is_accepted(self):
        self.assertEqual(codes(GOOD.replace("Copyright 2026", "Copyright 2025")), [])

    def test_comments_and_strings_are_ignored(self):
        src = GOOD + '\n-- admit axiom answer(sorry)\n/- nested /- admit -/ axiom -/\n'
        src = src.replace("namespace TwinPrimes",
                          'namespace TwinPrimes\n\ndef label : String := "admit axiom sorry"')
        self.assertEqual(codes(src), [])


class CopyrightTests(unittest.TestCase):
    def test_missing_header(self):
        self.assertIn("FC001", codes(BODY))

    def test_wrong_owner(self):
        ds = diags(GOOD.replace("The Formal Conjectures Authors.", "Jane Doe"), code="FC001")
        self.assertTrue(ds)
        self.assertEqual(ds[0].severity, "error")
        self.assertIn("Jane Doe", ds[0].message)

    def test_bad_year(self):
        self.assertIn("FC002", codes(GOOD.replace("Copyright 2026", "Copyright 26")))

    def test_altered_license_text(self):
        src = GOOD.replace("limitations under the License.", "limitations under the license.")
        self.assertIn("FC001", codes(src))

    def test_missing_blank_license_url_line(self):
        src = GOOD.replace("https://www.apache.org/licenses/LICENSE-2.0",
                           "http://www.apache.org/licenses/LICENSE-2.0")
        self.assertIn("FC001", codes(src))


class AttributeTests(unittest.TestCase):
    def test_unknown_category(self):
        ds = diags(GOOD.replace("category research open", "category research opn"), code="FC101")
        self.assertEqual(len(ds), 1)
        self.assertIn("research open", ds[0].message)

    def test_missing_category(self):
        src = GOOD.replace("@[category research open, question, AMS 11]", "@[AMS 11]")
        self.assertIn("FC102", codes(src))

    def test_duplicate_category(self):
        src = GOOD.replace("@[category research open, question, AMS 11]",
                           "@[category research open, category test, AMS 11]")
        self.assertIn("FC103", codes(src))

    def test_invalid_ams_codes(self):
        for bad in ("2", "4", "9", "99", "21"):
            with self.subTest(bad=bad):
                src = GOOD.replace("AMS 11]", "AMS " + bad + "]")
                self.assertIn("FC104", codes(src))

    def test_valid_ams_codes(self):
        for good in ("0", "5 11", "20", "97", "52 5"):
            with self.subTest(good=good):
                src = GOOD.replace("AMS 11]", "AMS " + good + "]")
                self.assertNotIn("FC104", codes(src))

    def test_missing_ams(self):
        src = GOOD.replace("@[category research open, question, AMS 11]",
                           "@[category research open, question]")
        self.assertIn("FC105", codes(src))

    def test_duplicate_ams(self):
        src = GOOD.replace("AMS 11]", "AMS 11 11]")
        self.assertIn("FC106", codes(src))

    def test_multiline_attribute(self):
        src = GOOD.replace("@[category research open, question, AMS 11]",
                           "@[category research open, AMS 11,\n  question]")
        self.assertEqual(codes(src), [])

    def test_question_on_test_category(self):
        src = GOOD.replace("category research open, question", "category test, question")
        self.assertIn("FC107", codes(src))

    def test_malformed_question(self):
        src = GOOD.replace("question, AMS", "question values, AMS")
        self.assertIn("FC108", codes(src))

    def test_formal_proof_attribute_with_commas_in_string(self):
        src = GOOD.replace(
            "@[category research open, question, AMS 11]",
            '@[category research solved, AMS 11, formal_proof using lean4 at "https://x.example/a,b"]')
        self.assertEqual([c for c in codes(src) if c.startswith("FC1")], [])

    def test_example_inside_proof_is_not_a_statement(self):
        src = GOOD.replace("  sorry\n", "  have h : True := by\n    sorry\n  sorry\n")
        src = src.replace("end TwinPrimes", "example : True := trivial\n\nend TwinPrimes")
        # the trailing `example` is a statement without attributes
        self.assertIn("FC102", codes(src))
        src2 = GOOD.replace("end TwinPrimes", "")  + ""
        self.assertEqual(codes(src2), [])


class DocstringTests(unittest.TestCase):
    def test_missing_module_docstring(self):
        start = GOOD.index("/--!".replace("--", "-"))
        end = GOOD.index("-/", start) + 2
        self.assertIn("FC201", codes(GOOD[:start] + GOOD[end:]))

    def test_duplicate_module_docstring(self):
        src = GOOD.replace("namespace TwinPrimes", "/-! ## Notes -/\n\nnamespace TwinPrimes")
        self.assertIn("FC202", codes(src))

    def test_missing_declaration_docstring(self):
        src = GOOD.replace(
            "/-- Are there infinitely many primes $p$ such that $p + 2$ is prime? -/\n", "")
        self.assertIn("FC203", codes(src))

    def test_test_category_needs_no_docstring(self):
        src = GOOD.replace(
            "/-- Are there infinitely many primes $p$ such that $p + 2$ is prime? -/\n", "")
        src = src.replace("category research open, question", "category test")
        self.assertNotIn("FC203", codes(src))

    def test_empty_link_url(self):
        src = GOOD.replace("(https://en.wikipedia.org/wiki/Twin_prime)", "()")
        self.assertIn("FC205", codes(src))

    def test_unclosed_link(self):
        src = GOOD.replace("(https://en.wikipedia.org/wiki/Twin_prime)",
                           "(https://en.wikipedia.org/wiki/Twin_prime")
        self.assertIn("FC205", codes(src))

    def test_url_with_space_is_malformed(self):
        src = GOOD.replace("wiki/Twin_prime)", "paper.pdf Problem 3)")
        self.assertIn("FC205", codes(src))

    def test_link_title_is_fine(self):
        src = GOOD.replace("wiki/Twin_prime)", 'wiki/Twin_prime "Twin prime")')
        self.assertNotIn("FC205", codes(src))

    def test_wrapped_link_is_fine(self):
        src = GOOD.replace("- [Twin primes](https://en.wikipedia.org/wiki/Twin_prime)",
                           "- [Twin primes](\n  https://en.wikipedia.org/wiki/Twin_prime)")
        self.assertNotIn("FC205", codes(src))

    def test_module_docstring_without_reference(self):
        src = GOOD.replace(
            "*References:*\n- [Twin primes](https://en.wikipedia.org/wiki/Twin_prime)\n", "")
        self.assertIn("FC206", codes(src))

    def test_missing_module_keyword_and_expose(self):
        src = GOOD.replace("module\n", "", 1).replace("@[expose] public section", "")
        self.assertEqual(codes(src).count("FC207"), 2)


class PlaceholderTests(unittest.TestCase):
    def test_admit_is_error(self):
        ds = diags(GOOD.replace("  sorry", "  admit"), code="FC301")
        self.assertEqual(len(ds), 1)
        self.assertEqual(ds[0].severity, "error")

    def test_axiom_is_error(self):
        src = GOOD.replace("namespace TwinPrimes", "namespace TwinPrimes\n\naxiom cheat : False")
        ds = diags(src, code="FC302")
        self.assertEqual(len(ds), 1)

    def test_deprecated_answer_syntax(self):
        src = GOOD.replace("{p : Nat | Nat.Prime p /\\ Nat.Prime (p + 2)}.Infinite",
                           "answer(sorry) = True")
        self.assertIn("FC303", codes(src))

    def test_answer_definition_with_sorry_is_allowed(self):
        src = GOOD.replace(
            "/-- Are there",
            "def twin_primes.answer : Prop := sorry\n\n/-- Are there")
        src = src.replace("question, AMS", "question value, AMS")
        self.assertEqual(codes(src), [])

    def test_placeholder_definition_is_flagged(self):
        src = GOOD.replace("namespace TwinPrimes",
                           "namespace TwinPrimes\n\ndef mystery : Type := sorry")
        self.assertIn("FC304", codes(src))

    def test_open_statement_without_sorry_is_info(self):
        src = GOOD.replace("  sorry", "  trivial")
        ds = diags(src, code="FC305")
        self.assertEqual(len(ds), 1)
        self.assertEqual(ds[0].severity, "info")

    def test_answer_definition_without_value_question(self):
        src = GOOD.replace(
            "/-- Are there",
            "def something.answer : Nat := sorry\n\n/-- Are there")
        self.assertIn("FC306", codes(src))


class ModuleNameTests(unittest.TestCase):
    def test_oeis_digit_module(self):
        self.assertEqual(fc_lint.module_name_for_path("FormalConjectures/OEIS/12345.lean"),
                         "FormalConjectures.OEIS.\u00ab12345\u00bb")

    def test_kourovka_module(self):
        self.assertEqual(fc_lint.module_name_for_path("FormalConjectures/Kourovka/17_1.lean"),
                         "FormalConjectures.Kourovka.\u00ab17_1\u00bb")

    def test_nested_and_absolute_paths(self):
        self.assertEqual(
            fc_lint.module_name_for_path("/some/checkout/FormalConjectures/Arxiv/2507.17780/1.lean"),
            "FormalConjectures.Arxiv.\u00ab2507.17780\u00bb.\u00ab1\u00bb")

    def test_plain_module(self):
        self.assertFalse(fc_lint.needs_guillemets(PATH))
        self.assertTrue(fc_lint.needs_guillemets("FormalConjectures/OEIS/12345.lean"))

    def test_build_command_reported(self):
        res = fc_lint.lint_source(GOOD, "FormalConjectures/OEIS/12345.lean")
        self.assertEqual(res.build_command,
                         "lake build FormalConjectures.OEIS.\u00ab12345\u00bb")

    def test_oeis_leading_zero(self):
        self.assertIn("FC402", codes(GOOD, "FormalConjectures/OEIS/0123.lean"))


class CliTests(unittest.TestCase):
    def run_cli(self, args):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            rc = fc_lint.main(args)
        return rc, out.getvalue()

    def test_cli_exit_codes_and_directory_walk(self):
        with tempfile.TemporaryDirectory() as d:
            sub = os.path.join(d, "FormalConjectures", "OEIS")
            os.makedirs(sub)
            good = os.path.join(sub, "12345.lean")
            with open(good, "w", encoding="utf-8") as fh:
                fh.write(GOOD)
            rc, out = self.run_cli([d])
            self.assertEqual(rc, 0)
            self.assertIn("lake build FormalConjectures.OEIS.\u00ab12345\u00bb", out)
            rc, out = self.run_cli(["--build-commands", good])
            self.assertEqual(out.strip(),
                             "lake build FormalConjectures.OEIS.\u00ab12345\u00bb")
            bad = os.path.join(sub, "Bad.lean")
            with open(bad, "w", encoding="utf-8") as fh:
                fh.write(GOOD.replace("  sorry", "  admit"))
            rc, out = self.run_cli([bad, "--color", "never"])
            self.assertEqual(rc, 1)
            self.assertIn("FC301", out)
            # read-only: the file is unchanged
            with open(bad, encoding="utf-8") as fh:
                self.assertEqual(fh.read(), GOOD.replace("  sorry", "  admit"))

    def test_strict_mode_and_json(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "Warn.lean")
            with open(p, "w", encoding="utf-8") as fh:
                fh.write(GOOD.replace("module\n", "", 1))
            self.assertEqual(self.run_cli([p])[0], 0)
            self.assertEqual(self.run_cli([p, "--strict"])[0], 1)
            rc, out = self.run_cli([p, "--format", "json"])
            self.assertIn('"FC207"', out)

    def test_missing_file(self):
        rc, _ = self.run_cli(["/nonexistent/file.lean"])
        self.assertEqual(rc, 2)

    def test_list_rules(self):
        rc, out = self.run_cli(["--list-rules"])
        self.assertEqual(rc, 0)
        self.assertIn("FC001", out)


if __name__ == "__main__":
    unittest.main()
