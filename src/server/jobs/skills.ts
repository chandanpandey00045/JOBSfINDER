/** Canonical skill -> aliases. Matching is case-insensitive unless listed in CASE_SENSITIVE. */
const TAXONOMY: Record<string, string[]> = {
  Python: ["python"], SQL: ["sql", "t-sql", "pl/sql", "tsql"], PySpark: ["pyspark"],
  "Apache Spark": ["apache spark", "spark sql", "spark streaming", "spark"],
  "Azure Databricks": ["azure databricks"], Databricks: ["databricks", "delta lake", "delta live tables"],
  Azure: ["azure"], "Azure Data Factory": ["azure data factory", "data factory", "adf"],
  "Azure Synapse": ["synapse"], ADLS: ["adls", "azure data lake"], "Microsoft Fabric": ["microsoft fabric"],
  Pandas: ["pandas"], NumPy: ["numpy"], MySQL: ["mysql"], PostgreSQL: ["postgresql", "postgres"],
  "SQL Server": ["sql server", "mssql"], Oracle: ["oracle db", "oracle database", "oracle sql"],
  MongoDB: ["mongodb"], Redis: ["redis"], Cassandra: ["cassandra"], Elasticsearch: ["elasticsearch"],
  "Data Engineering": ["data engineering", "data engineer"], ETL: ["etl", "elt"],
  "Data Warehousing": ["data warehouse", "data warehousing", "dwh"], "Data Modeling": ["data modeling", "data modelling"],
  "Data Pipelines": ["data pipeline", "data pipelines"], "Data Lake": ["data lake", "lakehouse"],
  Airflow: ["airflow"], dbt: ["dbt"], Kafka: ["kafka"], Hadoop: ["hadoop", "hdfs"], Hive: ["hive"],
  Snowflake: ["snowflake"], Redshift: ["redshift"], BigQuery: ["bigquery", "big query"],
  AWS: ["aws", "amazon web services"], "AWS Glue": ["aws glue"], GCP: ["gcp", "google cloud"],
  "Power BI": ["power bi", "powerbi"], Tableau: ["tableau"], Excel: ["MS Excel", "Microsoft Excel", "Advanced Excel"],
  Docker: ["docker"], Kubernetes: ["kubernetes", "k8s"], Terraform: ["terraform"], Git: ["git", "github", "gitlab ci"],
  "CI/CD": ["ci/cd", "cicd", "continuous integration"], Linux: ["linux", "unix"], "Shell Scripting": ["shell scripting", "bash"],
  "REST APIs": ["rest api", "rest apis", "restful"], FastAPI: ["fastapi"], Django: ["django"], Flask: ["flask"],
  Java: ["java"], Scala: ["scala"], "C++": ["c++"], "C#": ["c#"], ".NET": [".net"], Go: ["golang"],
  JavaScript: ["javascript"], TypeScript: ["typescript"], React: ["react", "react.js", "reactjs"],
  "Next.js": ["next.js", "nextjs"], "Node.js": ["node.js", "nodejs"], HTML: ["html"], CSS: ["css"],
  "Machine Learning": ["machine learning"], "Deep Learning": ["deep learning"], TensorFlow: ["tensorflow"],
  PyTorch: ["pytorch"], "scikit-learn": ["scikit-learn", "sklearn"], MLflow: ["mlflow"], LLM: ["llm", "generative ai", "genai"],
  Agile: ["agile", "scrum"], JIRA: ["jira"],
};

/** Having the key skill also demonstrates these. */
const IMPLIES: Record<string, string[]> = {
  PySpark: ["Apache Spark", "Python"], "Azure Databricks": ["Databricks", "Azure"], "Azure Data Factory": ["Azure"],
  "Azure Synapse": ["Azure"], ADLS: ["Azure"], MySQL: ["SQL"], PostgreSQL: ["SQL"], "SQL Server": ["SQL"],
  Pandas: ["Python"], "AWS Glue": ["AWS"], "Next.js": ["React"], FastAPI: ["Python"], Django: ["Python"], Flask: ["Python"],
};

const CASE_SENSITIVE = new Set(["Excel"]);
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const PATTERNS = Object.entries(TAXONOMY).map(([name, aliases]) => ({
  name,
  // Boundaries that work for "C++", "C#" and ".NET", and keep "sql" out of "MySQL".
  pattern: new RegExp(
    `(?<![A-Za-z0-9])(?:${aliases.map(escape).join("|")})(?![A-Za-z0-9+#])`,
    CASE_SENSITIVE.has(name) ? "" : "i",
  ),
}));

export function extractSkills(text: string): string[] {
  return PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ name }) => name);
}

export function canonicalSkill(raw: string): string {
  const value = raw.trim();
  const lower = value.toLowerCase();
  const hit = Object.entries(TAXONOMY).find(
    ([name, aliases]) => name.toLowerCase() === lower || aliases.some((a) => a.toLowerCase() === lower),
  );
  return hit ? hit[0] : value;
}

export function expandSkills(skills: string[]): Set<string> {
  const result = new Set<string>();
  for (const skill of skills.map(canonicalSkill)) {
    result.add(skill);
    for (const implied of IMPLIES[skill] ?? []) result.add(implied);
  }
  return result;
}

/** Skills mentioned only after a "nice to have" style heading are optional. */
export function extractJobSkills(title: string, description: string, tags: string[] = []) {
  const marker = /\b(nice[- ]to[- ]haves?|good[- ]to[- ]haves?|preferred (?:skills|qualifications)|bonus points|added advantage)\b/i;
  const split = description.search(marker);
  const core = split > 0 ? description.slice(0, split) : description;
  const required = new Set(extractSkills(`${title}\n${core}\n${tags.join(", ")}`));
  return extractSkills(`${title}\n${description}\n${tags.join(", ")}`).map((name) => ({ name, required: required.has(name) }));
}
