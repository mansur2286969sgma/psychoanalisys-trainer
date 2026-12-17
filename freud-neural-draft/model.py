"""Small CPU character language model, trained from scratch."""
from torch import nn

class CaseModel(nn.Module):
    def __init__(self, vocab_size, embedding_dim=64, hidden_size=128):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, embedding_dim)
        self.gru = nn.GRU(embedding_dim, hidden_size, batch_first=True)
        self.head = nn.Linear(hidden_size, vocab_size)

    def forward(self, tokens, hidden=None):
        values, hidden = self.gru(self.embedding(tokens), hidden)
        return self.head(values), hidden
