"""Train next-character prediction, with held-out endings of each case."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import torch
from torch.nn import functional as F
from model import CaseModel
from prepare_data import ROOT, prepare

def positive(value):
    value = int(value)
    if value < 1:
        raise argparse.ArgumentTypeError("must be positive")
    return value

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=ROOT / "data/cases.jsonl")
    parser.add_argument("--epochs", type=positive, default=5)
    parser.add_argument("--steps", type=positive, default=150)
    parser.add_argument("--batch-size", type=positive, default=16)
    parser.add_argument("--seq-len", type=positive, default=96)
    parser.add_argument("--threads", type=positive, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=ROOT / "models/model.pt")
    args = parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    if not args.data.exists() and args.data.resolve() == (ROOT / "data/cases.jsonl").resolve():
        prepare()
    records = [json.loads(s) for s in args.data.read_text(encoding="utf-8-sig").splitlines() if s.strip()]
    if not records or any(not isinstance(r.get("text"), str) or not r["text"].strip() for r in records):
        raise ValueError("Every JSONL record needs non-empty text")
    # Split before sampling windows: training never sees validation sections.
    train_texts, val_texts = [], []
    for record in records:
        cut = int(len(record["text"]) * 0.8)
        train_texts.append(record["text"][:cut])
        val_texts.append(record["text"][cut:])
    if any(len(s) <= args.seq_len for s in train_texts + val_texts):
        raise ValueError("Cases too short; reduce --seq-len")
    chars = ["<UNK>"] + sorted(set("".join(train_texts)))
    lookup = {c: i for i, c in enumerate(chars)}
    encode = lambda s: torch.tensor([lookup.get(c, 0) for c in s], dtype=torch.long)
    training, validation = [encode(s) for s in train_texts], [encode(s) for s in val_texts]
    config = {"vocab_size": len(chars), "embedding_dim": 64, "hidden_size": 128}
    model = CaseModel(**config)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.003)

    def batch(documents, generator=None):
        xs, ys = [], []
        for _ in range(args.batch_size):
            document = documents[int(torch.randint(len(documents), (1,), generator=generator))]
            start = int(torch.randint(len(document) - args.seq_len, (1,), generator=generator))
            xs.append(document[start:start + args.seq_len])
            ys.append(document[start + 1:start + args.seq_len + 1])
        return torch.stack(xs), torch.stack(ys)

    @torch.no_grad()
    def evaluate():
        model.eval()
        loss, correct, total = 0.0, 0, 0
        generator = torch.Generator().manual_seed(2026)
        for _ in range(10):
            x, y = batch(validation, generator)
            logits, _ = model(x)
            loss += F.cross_entropy(logits.flatten(0, 1), y.flatten()).item()
            correct += (logits.argmax(-1) == y).sum().item()
            total += y.numel()
        return loss / 10, correct / total

    baseline_loss, baseline_accuracy = evaluate()
    print(f"CPU | parameters={sum(p.numel() for p in model.parameters()):,} | cases={len(records)} | vocab={len(chars)}", flush=True)
    print(f"Before training: val_loss={baseline_loss:.4f} val_char_accuracy={baseline_accuracy:.2%}", flush=True)
    history = []
    for epoch in range(1, args.epochs + 1):
        model.train()
        loss_sum, correct, total = 0.0, 0, 0
        for _ in range(args.steps):
            x, y = batch(training)
            logits, _ = model(x)
            loss = F.cross_entropy(logits.flatten(0, 1), y.flatten())
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            loss_sum += loss.item()
            correct += (logits.detach().argmax(-1) == y).sum().item()
            total += y.numel()
        val_loss, val_accuracy = evaluate()
        metrics = {"epoch": epoch, "loss": loss_sum / args.steps, "char_accuracy": correct / total,
                   "val_loss": val_loss, "val_char_accuracy": val_accuracy, "val_perplexity": math.exp(val_loss)}
        history.append(metrics)
        print(f"Epoch {epoch}/{args.epochs}: loss={metrics['loss']:.4f} accuracy={metrics['char_accuracy']:.2%} "
              f"val_loss={val_loss:.4f} val_accuracy={val_accuracy:.2%}", flush=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"format_version": 1, "state_dict": model.state_dict(), "config": config,
                "chars": chars, "seed": args.seed}, args.output)
    report = {"device": "cpu", "baseline_val_loss": baseline_loss,
              "data_sha256": hashlib.sha256(args.data.read_bytes()).hexdigest(),
              "case_ids": [r.get("id", "unknown") for r in records],
              "split": "80/20 within each case; not an independent-case benchmark", "epochs": history}
    args.output.with_suffix(".metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved weights: {args.output}", flush=True)

if __name__ == "__main__":
    main()
