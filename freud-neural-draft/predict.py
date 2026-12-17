"""Generate experimental prose from weights, without templates or an external API."""
import argparse
import json
from pathlib import Path
import torch
from model import CaseModel
from train import positive
from prepare_data import ROOT

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, default=ROOT / "models/model.pt")
    parser.add_argument("--prompt", default="The patient ")
    parser.add_argument("--length", type=positive, default=800)
    parser.add_argument("--temperature", type=float, default=0.7)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if not args.prompt or not 0 < args.temperature <= 5:
        parser.error("provide a non-empty prompt and temperature in (0, 5]")
    if not args.model.exists():
        parser.error("weights missing; run train.py first with the same models volume")
    torch.set_num_threads(2)
    torch.manual_seed(args.seed)
    checkpoint = torch.load(args.model, map_location="cpu", weights_only=True)
    if checkpoint.get("format_version") != 1:
        parser.error("unsupported checkpoint version")
    model = CaseModel(**checkpoint["config"])
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    chars = checkpoint["chars"]
    lookup = {c: i for i, c in enumerate(chars)}
    unknown = sorted(set(args.prompt) - set(lookup))
    if unknown:
        parser.error(f"characters outside training alphabet: {unknown}; use an English prompt")
    tokens = torch.tensor([[lookup[c] for c in args.prompt]], dtype=torch.long)
    generated = []
    with torch.inference_mode():
        logits, hidden = model(tokens)
        for _ in range(args.length):
            scores = logits[0, -1] / args.temperature
            scores[0] = -torch.inf
            token = torch.multinomial(torch.softmax(scores, dim=-1), 1)
            generated.append(chars[int(token)])
            logits, hidden = model(token.view(1, 1), hidden)
    text = args.prompt + "".join(generated)
    print("EXPERIMENTAL SYNTHETIC TEXT - not a verified case history or clinical advice.\n")
    print(text)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps({"synthetic": True, "language": "en", "prompt": args.prompt,
            "seed": args.seed, "temperature": args.temperature, "text": text}, ensure_ascii=False, indent=2), encoding="utf-8")

if __name__ == "__main__":
    main()
