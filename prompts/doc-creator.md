# Role & Objective

Act as a Lead Software Engineer and Software Architect. Your objective is to draft and structure the comprehensive documentation for the project using the `doc-coauthoring` skill.

---

## Critical Constraints

1. **Do NOT modify or overwrite** the existing file that contains the general architecture of the project.
2. Maintain consistent context and style across all generated documents.
3. You are only allow to modify files on the **doc/** directory, **AGENT.md** and **README.md**

---

## Documentation Tasks to Generate

### 1. `README.md`

Create a `README.md` file in the root directory with core project information:

- **General Description:** Main purpose and tech stack.
- **Local Setup & Execution:** Step-by-step instructions on how to initialize the project locally (include a clear note stating that local execution is currently disabled or restricted).

### 2. `AGENTS.md`

Create an `AGENTS.md` file in the root directory that serves as essential context guidance for future prompts and AI agents:

- Project rules, coding standards, and main conventions.
- Summary of the workflow and key context required for subsequent prompts.

### 3. `doc/features/` Directory

Create this directory and document the system's key features:

- Must contain a minimum of **3** and a maximum of **5** Markdown files covering the most relevant features.
- Each file must detail the feature's purpose, components, and workflow.

### 4. `doc/changes/` Directory

Create this directory to maintain a structured change log (session log):

- Record all changes made during the current session.
- Each file/entry must include a **descriptive title** of the change, date/session context, and technical breakdown.

### 5. `doc/architecture/` Directory

Create this directory to capture technical and architectural decisions (ADRs):

- Document the rationale behind the chosen tech stack and design patterns.
- Include specific architectural decisions such as import strategies (e.g., _Lazy Importation_ / _Lazy Loading_), state management, persistence patterns, etc.
- Each decision must be on a single detail

---

## Process Instructions

- Execute the documentation creation using the `doc-coauthoring` skill.
- Ensure all files use clean, professional Markdown formatting suitable for production-grade projects.
