# RAG System

A retrieval-augmented question answering service.

## API

Accept OpenAI-compatible requests and stream the output of the [Answerer](#answerer).

## Retrieval

Find evidence in indexed documents.

### Searcher

Search relevant fragments using [Vector storage](#vector-storage).

### Reranker

Rank results from the [Searcher](#searcher).

## Generation

Produce grounded answers.

### Answerer

Use evidence from the [Reranker](#reranker).

### Citations

Resolve markers from the [Answerer](#answerer).

## Storage

### Vector storage

Store document embeddings and metadata.
