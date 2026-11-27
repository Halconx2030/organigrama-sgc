"""Ajuste de texto y tamaño de fuente adaptativo para tarjetas SVG."""

from __future__ import annotations


def _split_long_words(raw_words: list[str], max_chars_per_line: int) -> list[str]:
    words: list[str] = []
    for word in raw_words:
        if len(word) <= max_chars_per_line:
            words.append(word)
        else:
            for idx in range(0, len(word), max_chars_per_line):
                words.append(word[idx : idx + max_chars_per_line])
    return words


def wrap_text_lines(text: str, max_chars_per_line: int = 17) -> list[str]:
    """Divide títulos largos en hasta 4 líneas equilibradas dentro de la tarjeta."""
    raw_words = [w for w in str(text or "").strip().upper().split() if w]
    if not raw_words:
        return ["SIN NOMBRE"]

    words = _split_long_words(raw_words, max_chars_per_line)
    lines: list[str] = []
    current_line = ""

    for word in words:
        if not current_line:
            current_line = word
        elif len(current_line) + 1 + len(word) <= max_chars_per_line:
            current_line = f"{current_line} {word}"
        else:
            lines.append(current_line)
            current_line = word
    if current_line:
        lines.append(current_line)

    if len(lines) > 4:
        return [lines[0], lines[1], lines[2], " ".join(lines[3:])]
    return lines


def compute_adaptive_font_size(
    lines: list[str],
    width: float,
    height: float,
    is_staff: bool,
) -> float:
    """Calcula tamaño de fuente adaptativo para que el texto quepa dentro del rectángulo."""
    max_line_len = max((len(line) for line in lines), default=1)
    max_by_width = (width - 10.0) / (max_line_len * 0.64)
    max_by_height = (height - 8.0) / (len(lines) * 1.28)
    base_size = 8.2 if is_staff else 9.2
    return max(5.5, min(base_size, max_by_width, max_by_height))
