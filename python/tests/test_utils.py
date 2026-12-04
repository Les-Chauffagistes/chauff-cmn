import math

import pytest

from chauff_cmn.utils import from_number_to_string, from_string_to_number, obfuscate_address


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12", 12.0),
        ("1.5", 1.5),
        ("5.0", 5.0),
        ("-5", -5.0),
        ("2.5e3", 2500.0),
        ("1K", 1e3),
        ("1k", 1e3),
        ("1.5K", 1500.0),
        ("1 K", 1e3),
        ("1K ", 1e3),
        ("-5K", -5000.0),
        ("2M", 2e6),
        ("3G", 3e9),
        ("1.1T", 1.1e12),
        ("1 P", 1e15),
        ("2E", 2e18),
    ],
)
def test_from_string_to_number(raw, expected):
    assert from_string_to_number(raw) == pytest.approx(expected)


@pytest.mark.parametrize("raw", ["", "   ", "abc", "1X", "K", "1.2.3K"])
def test_from_string_to_number_invalid(raw):
    with pytest.raises(ValueError):
        from_string_to_number(raw)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, "0"),
        (42, "42"),
        (5.0, "5"),
        (999, "999"),
        (1000, "1 K"),
        (1500, "1.5 K"),
        (1234567, "1.23 M"),
        (4.35e6, "4.35 M"),
        (2e9, "2 G"),
        (1e12, "1 T"),
        (1e15, "1 P"),
        (3e18, "3 E"),
        (-5e6, "-5 M"),
        (-42, "-42"),
    ],
)
def test_from_number_to_string(value, expected):
    assert from_number_to_string(value) == expected


def test_from_number_to_string_precision():
    assert from_number_to_string(1234567, precision=5) == "1.2346 M"


@pytest.mark.parametrize("value", [math.nan, math.inf, -math.inf])
def test_from_number_to_string_non_finite(value):
    with pytest.raises(ValueError):
        from_number_to_string(value)


@pytest.mark.parametrize("value", [0, 7, 1500, 2.5e6, 1e12, 4e15, 3e18, -1500])
def test_round_trip(value):
    assert from_string_to_number(from_number_to_string(value)) == pytest.approx(value)


def test_obfuscate_address():
    assert obfuscate_address("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh") == "bc1qx…lh"
