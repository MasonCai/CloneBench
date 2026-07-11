#!/usr/bin/env python3
"""Generate deterministic synthetic AB1 fixtures for CloneBench.

These files are development fixtures, not instrument output. The writer uses
the public ABIF directory layout and the G/A/T/C channel convention consumed by
``@teselagen/bio-parsers``. Its structure was cross-checked against the
BSD-3-Clause/Apache-2.0 HyraxBio hyraxAbif reference implementation included in
the user-provided ``ab1/`` reference folder.

No third-party or patient sequence is embedded. Re-running this script must
produce byte-for-byte identical output.
"""

from __future__ import annotations

import argparse
import json
import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Mapping, Sequence


REFERENCE = "ATGCGTACCGGATTCAAGCTTGGATCCGAGCTCGAGTCTAGAGGGCCCATCGATACGTAA"
TRACE_ORDER = "GATC"
TRACE_CURVE = (0, 32, 160, 640, 1600, 3200, 1600, 640, 160, 32, 0, 0)
PEAK_INDEX = TRACE_CURVE.index(max(TRACE_CURVE))


@dataclass(frozen=True)
class DirectoryEntry:
    tag: str
    number: int
    element_type: int
    element_size: int
    data: bytes
    element_count: int

    @property
    def data_size(self) -> int:
        return len(self.data)


def pack_shorts(values: Iterable[int]) -> bytes:
    return b"".join(
        struct.pack(">h", max(-32768, min(32767, int(value))))
        for value in values
    )


def char_entry(tag: str, number: int, value: str) -> DirectoryEntry:
    data = value.encode("ascii")
    return DirectoryEntry(tag, number, 2, 1, data, len(data))


def byte_entry(tag: str, number: int, values: Sequence[int]) -> DirectoryEntry:
    data = bytes(max(0, min(255, int(value))) for value in values)
    return DirectoryEntry(tag, number, 1, 1, data, len(values))


def quality_entry(tag: str, number: int, values: Sequence[int]) -> DirectoryEntry:
    """ABIF PCON stores Phred bytes under the char element type."""

    data = bytes(max(0, min(255, int(value))) for value in values)
    return DirectoryEntry(tag, number, 2, 1, data, len(values))


def short_entry(tag: str, number: int, values: Sequence[int]) -> DirectoryEntry:
    data = pack_shorts(values)
    return DirectoryEntry(tag, number, 4, 2, data, len(values))


def pstring_entry(tag: str, number: int, value: str) -> DirectoryEntry:
    encoded = value.encode("ascii")[:255]
    data = bytes((len(encoded),)) + encoded
    return DirectoryEntry(tag, number, 18, 1, data, len(data))


def pack_directory(entry: DirectoryEntry, data_offset: int) -> bytes:
    tag = entry.tag.encode("ascii")[:4].ljust(4, b" ")
    offset_or_data = (
        struct.pack(">I", data_offset)
        if entry.data_size > 4
        else entry.data.ljust(4, b"\0")
    )
    return b"".join(
        (
            tag,
            struct.pack(">I", entry.number),
            struct.pack(">H", entry.element_type),
            struct.pack(">H", entry.element_size),
            struct.pack(">I", entry.element_count),
            struct.pack(">I", entry.data_size),
            offset_or_data,
            struct.pack(">I", 0),
        )
    )


def write_abif(path: Path, entries: Sequence[DirectoryEntry]) -> None:
    """Write a compact, standards-shaped ABIF container."""

    external = [entry for entry in entries if entry.data_size > 4]
    data_size = sum(entry.data_size for entry in external)
    directory_offset = 128 + data_size

    root_bytes = b"".join(
        (
            b"tdir",
            struct.pack(">I", 1),
            struct.pack(">H", 1023),
            struct.pack(">H", 28),
            struct.pack(">I", len(entries)),
            struct.pack(">I", len(entries) * 28),
            struct.pack(">I", directory_offset),
            struct.pack(">I", 0),
        )
    )

    offsets: dict[tuple[str, int], int] = {}
    cursor = 128
    for entry in external:
        offsets[(entry.tag, entry.number)] = cursor
        cursor += entry.data_size

    output = bytearray(b"ABIF" + struct.pack(">H", 101) + root_bytes)
    output.extend(b"\0" * (128 - len(output)))
    for entry in external:
        output.extend(entry.data)
    for entry in entries:
        output.extend(
            pack_directory(entry, offsets.get((entry.tag, entry.number), 0))
        )

    if len(output) != directory_offset + len(entries) * 28:
        raise AssertionError("ABIF size does not match root directory metadata")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(output)


def build_traces(
    sequence: str,
    secondary_peaks: Mapping[int, tuple[str, float]] | None = None,
) -> tuple[dict[str, list[int]], list[int]]:
    secondary_peaks = secondary_peaks or {}
    traces = {base: [] for base in "ACGT"}
    peak_locations: list[int] = []

    for index, called_base in enumerate(sequence):
        if called_base not in traces:
            raise ValueError(f"unsupported base {called_base!r} at index {index}")
        secondary_base, secondary_ratio = secondary_peaks.get(index, ("", 0.0))
        for base in traces:
            ratio = (
                1.0
                if base == called_base
                else secondary_ratio
                if base == secondary_base
                else 0.0
            )
            traces[base].extend(round(value * ratio) for value in TRACE_CURVE)
        peak_locations.append(index * len(TRACE_CURVE) + PEAK_INDEX)
    return traces, peak_locations


def write_synthetic_ab1(
    path: Path,
    sequence: str,
    *,
    qualities: Sequence[int] | None = None,
    secondary_peaks: Mapping[int, tuple[str, float]] | None = None,
    sample_name: str,
) -> None:
    qualities = list(qualities if qualities is not None else [40] * len(sequence))
    if len(qualities) != len(sequence):
        raise ValueError("quality count must match sequence length")
    traces, peak_locations = build_traces(sequence, secondary_peaks)

    entries = [
        short_entry("DATA", 9, traces["G"]),
        short_entry("DATA", 10, traces["A"]),
        short_entry("DATA", 11, traces["T"]),
        short_entry("DATA", 12, traces["C"]),
        char_entry("FWO_", 1, TRACE_ORDER),
        short_entry("LANE", 1, [1]),
        char_entry("PBAS", 1, sequence),
        char_entry("PBAS", 2, sequence),
        quality_entry("PCON", 1, qualities),
        quality_entry("PCON", 2, qualities),
        short_entry("PLOC", 1, peak_locations),
        short_entry("PLOC", 2, peak_locations),
        pstring_entry("SMPL", 1, sample_name),
        pstring_entry(
            "CMNT", 1, "Synthetic CloneBench test fixture; not instrument output"
        ),
    ]
    write_abif(path, entries)


def circular_slice(sequence: str, start: int, length: int) -> str:
    return "".join(
        sequence[(start + offset) % len(sequence)] for offset in range(length)
    )


def fixture_cases() -> list[dict[str, object]]:
    cross_origin = circular_slice(REFERENCE, 45, len(REFERENCE))
    return [
        {"id": "clean", "sequence": REFERENCE},
        {"id": "snv", "sequence": REFERENCE[:30] + "A" + REFERENCE[31:]},
        {"id": "insertion", "sequence": REFERENCE[:25] + "GG" + REFERENCE[25:]},
        {"id": "deletion", "sequence": REFERENCE[:15] + REFERENCE[17:]},
        {
            "id": "cross-origin-snv",
            "sequence": cross_origin[:15] + "C" + cross_origin[16:],
        },
        {
            "id": "low-quality-mixed",
            "sequence": REFERENCE,
            "qualities": [10] * 15 + [40] * (len(REFERENCE) - 15),
            "secondary_peaks": {
                20: ("A", 0.55),
                21: ("C", 0.55),
                22: ("T", 0.55),
            },
        },
    ]


def generate(output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "reference.fasta").write_text(
        ">clonebench-synthetic-reference circular=true\n" + REFERENCE + "\n",
        encoding="ascii",
    )

    manifest_cases = []
    for case in fixture_cases():
        case_id = str(case["id"])
        file_name = f"{case_id}.ab1"
        write_synthetic_ab1(
            output_dir / file_name,
            str(case["sequence"]),
            qualities=case.get("qualities"),
            secondary_peaks=case.get("secondary_peaks"),
            sample_name=f"clonebench-{case_id}",
        )
        manifest_cases.append(
            {
                "id": case_id,
                "file": file_name,
                "readLength": len(str(case["sequence"])),
            }
        )

    manifest = {
        "schemaVersion": 1,
        "source": "project-created deterministic synthetic chromatograms",
        "license": "project repository license",
        "warning": "Synthetic development fixtures; not instrument output",
        "reference": "reference.fasta",
        "cases": manifest_cases,
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=True) + "\n",
        encoding="ascii",
    )


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=repo_root / "tests" / "corpus" / "synthetic" / "ab1",
    )
    args = parser.parse_args()
    generate(args.output_dir.resolve())


if __name__ == "__main__":
    main()
