import math

_SUFFIXES = {"K": 1e3, "M": 1e6, "G": 1e9, "T": 1e12, "P": 1e15, "E": 1e18}


def from_string_to_number(value: str) -> float:
    """Parse a number with an optional SI suffix (K, M, G, T, P, E; case-insensitive).

    Examples: "12" -> 12.0, "1.5K" -> 1500.0, "2 T" -> 2e12, "-5M" -> -5e6.
    Raises ValueError on empty or invalid input.
    """
    value = value.strip()
    if not value:
        raise ValueError("Empty value")
    suffix = value[-1].upper()
    if suffix in _SUFFIXES:
        return float(value[:-1]) * _SUFFIXES[suffix]
    return float(value)


def from_number_to_string(value: float, precision: int = 3) -> str:
    """Format a number with an SI suffix, keeping `precision` significant digits.

    Examples: 1500 -> "1.5 K", 1234567 -> "1.23 M", 42 -> "42".
    Raises ValueError on NaN or infinity.
    """
    if not math.isfinite(value):
        raise ValueError(f"Cannot format {value}")
    for suffix, factor in reversed(_SUFFIXES.items()):
        if abs(value) >= factor:
            return f"{value / factor:.{precision}g} {suffix}"
    return f"{value:.{precision}g}"


def obfuscate_address(address: str) -> str:
    """Obfuscate an address by keeping the first 5 and last 2 characters, replacing the rest with ellipsis."""
    return f"{address[:5]}…{address[-2:]}"
