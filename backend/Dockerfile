# syntax=docker/dockerfile:1
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml ./
COPY src ./src
RUN mvn -q -DskipTests package

FROM eclipse-temurin:17-jre
WORKDIR /app
RUN addgroup --system museum && adduser --system --ingroup museum museum \
    && mkdir -p /var/uploads \
    && chown -R museum:museum /var/uploads \
    && (command -v curl >/dev/null 2>&1 || (apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*))
COPY --from=build /workspace/target/museum-api-*.jar app.jar
USER museum
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
